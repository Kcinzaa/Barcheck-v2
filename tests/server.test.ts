import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '../server/db'
import { handleDb } from '../server/handler'
import { handleLine } from '../server/line'
import { SQL_FILES } from '../server/schema'

const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })
let db: Db
let pgl: PGlite
const jar: Record<string, string> = {}

async function call(who: string, body: any) {
  const res = await handleDb(new Request('http://x/api/db', { method: 'POST', headers: { 'content-type': 'application/json', cookie: jar[who] ?? '' }, body: JSON.stringify(body) }), db)
  const set = res.headers.get('set-cookie')
  if (set) jar[who] = set.split(';')[0]
  const json: any = await res.json()
  return { status: res.status, data: json.data, error: json.error?.message as string | undefined }
}
const query = (who: string, q: any) => call(who, { action: 'query', query: q })
const login = (who: string, password: string) => call(who, { action: 'signIn', email: `${who}@barcheck.local`, password })
const create = (username: string, role: string) => call('boss', { action: 'admin', body: { action: 'create', username, password: 'secret1', full_name: username, role, bar_id: 'mango-bar' } })
const req = (qty = 2, date = today) => ({ req_date: date, bar_id: 'mango-bar', item_code: 'A1', qty, batch_id: crypto.randomUUID(), doc_no: 'R-1' })
const soh = async () => (await query('boss', { table: 'items', op: 'select', columns: 'soh', filters: [['eq', 'code', 'A1']] })).data[0].soh

beforeAll(async () => {
  pgl = new PGlite({ extensions: { pgcrypto } })
  for (const file of SQL_FILES) await pgl.exec(readFileSync(file, 'utf8'))
  db = { tx: (queries) => pgl.transaction(async (tx) => { const out: any[][] = []; for (const q of queries) out.push((await tx.query(q.text, q.params)).rows as any[]); return out }) }
  // แอดมินคนแรก: เหมือนข้อมูลที่คัดลอกมาจาก Supabase (bcrypt $2a$)
  await pgl.query("insert into auth.users (email, encrypted_password) values ('boss@barcheck.local', crypt('bosspass', gen_salt('bf', 10)))")
  await pgl.query("update profiles set role = 'admin' where username = 'boss'")
  await login('boss', 'bosspass')
  await create('sam', 'staff')
  await create('sue', 'supervisor')
  await login('sam', 'secret1')
  await login('sue', 'secret1')
  await query('boss', { table: 'items', op: 'insert', values: { code: 'A1', grp: 'BEER', name: 'Beer', soh: 10, cost: 45.5 } })
}, 60_000)

describe('ล็อกอินและผู้ใช้', () => {
  it('รหัสผิดเข้าไม่ได้ และถูกพักเมื่อผิดหลายครั้ง', async () => {
    await create('lock', 'staff')
    for (let i = 0; i < 8; i++) expect((await login('lock', 'nope')).status).toBe(401)
    expect((await login('lock', 'secret1')).status).toBe(429)
  })
  it('ไม่ล็อกอินอ่านไม่ได้', async () => {
    expect((await query('nobody', { table: 'items', op: 'select' })).status).toBe(401)
  })
  it('พนักงานเพิ่มผู้ใช้ไม่ได้ ชื่อซ้ำไม่ได้', async () => {
    expect((await call('sam', { action: 'admin', body: { action: 'create', username: 'x99', password: 'secret1', role: 'admin' } })).status).toBe(403)
    expect((await create('sam', 'staff')).error).toContain('มีอยู่แล้ว')
  })
  it('เปลี่ยนรหัสแล้วรหัสเก่าใช้ไม่ได้', async () => {
    await create('pat', 'staff')
    await login('pat', 'secret1')
    await call('pat', { action: 'updatePassword', password: 'newpass9' })
    expect((await login('pat', 'secret1')).status).toBe(401)
    expect((await login('pat', 'newpass9')).status).toBe(200)
  })
  it('ออกจากระบบแล้วคุกกี้เดิมใช้ไม่ได้', async () => {
    await create('tom', 'staff')
    await login('tom', 'secret1')
    const old = jar.tom
    await call('tom', { action: 'signOut' })
    jar.tom = old
    expect((await call('tom', { action: 'session' })).data.user).toBeNull()
  })
})

describe('สิทธิ์ตามบทบาท (policy เดิม)', () => {
  it('พนักงานส่งใบเบิกของวันนี้ได้ สต็อกถูกตัด และตัวเลขกลับมาเป็นตัวเลข', async () => {
    const before = await soh()
    expect((await query('sam', { table: 'requisitions', op: 'insert', values: [req(2)] })).status).toBe(200)
    expect(await soh()).toBe(before - 2)
    const rows = (await query('sam', { table: 'requisitions', op: 'select', filters: [['eq', 'req_date', today]] })).data
    expect(rows[0]).toMatchObject({ qty: 2, req_date: today })
  })
  it('เบิกเกินสต็อกได้ข้อความเดิม', async () => {
    expect((await query('sam', { table: 'requisitions', op: 'insert', values: req(999) })).error).toContain('สต็อกคลังกลางไม่พอ')
  })
  it('พนักงานบันทึกย้อนหลังและลบไม่ได้ · ผู้ดูแลเขียนไม่ได้', async () => {
    expect((await query('sam', { table: 'requisitions', op: 'insert', values: req(1, '2020-01-01') })).status).toBe(403)
    const before = await soh()
    await query('sam', { table: 'requisitions', op: 'delete', filters: [['eq', 'req_date', today]] })
    expect(await soh()).toBe(before)
    expect((await query('sue', { table: 'requisitions', op: 'insert', values: req(1) })).status).toBe(403)
  })
  it('พนักงานอ่านความเคลื่อนไหวสต็อกและรายชื่อคนอื่นไม่ได้', async () => {
    await query('boss', { table: 'stock_movements', op: 'insert', values: { item_code: 'A1', kind: 'receive', qty: 5 } })
    expect((await query('sam', { table: 'stock_movements', op: 'select' })).data).toEqual([])
    expect((await query('sam', { table: 'profiles', op: 'select' })).data).toHaveLength(1)
    expect((await query('sue', { table: 'profiles', op: 'select' })).data.length).toBeGreaterThan(2)
  })
  it('upsert รายงานบาร์ แล้วมีประวัติการแก้ของคนนั้น', async () => {
    const values = { report_date: today, bar_id: 'mango-bar', rows: { beer: 3 }, report_by: 'sam' }
    for (const beer of [3, 4]) {
      const out = await query('sam', { table: 'bar_reports', op: 'upsert', values: { ...values, rows: { beer } }, onConflict: 'report_date,bar_id' })
      expect(out.error).toBeUndefined()
    }
    expect((await query('sam', { table: 'bar_reports', op: 'select' })).data).toMatchObject([{ rows: { beer: 4 } }])
    expect((await query('sue', { table: 'audit_log', op: 'select', filters: [['eq', 'tbl', 'bar_reports']] })).data.length).toBeGreaterThan(0)
  })
  it('Book: พนักงานจองแล้วเซ็นรับได้ แต่แก้กลับไม่ได้', async () => {
    await query('sam', { table: 'transfer_books', op: 'insert', values: [{ bar_id: 'mango-bar', book_date: today, status: 'booked', ref_no: 'B-1', lines: [{ code: 'A1', qty: 1 }] }] })
    const book = (await query('sam', { table: 'transfer_books', op: 'select' })).data[0]
    const id: [string, string, string][] = [['eq', 'id', book.id]]
    expect((await query('sam', { table: 'transfer_books', op: 'update', filters: id, values: { status: 'received', received_by: 'sam' } })).error).toBeUndefined()
    await query('sam', { table: 'transfer_books', op: 'update', filters: id, values: { status: 'booked' } })
    expect((await query('sam', { table: 'transfer_books', op: 'select' })).data[0].status).toBe('received')
  })
})

describe('กันคำสั่งอันตราย', () => {
  it.each([
    [{ table: 'auth.users', op: 'select' }],
    [{ table: 'line_targets', op: 'select' }],
    [{ table: 'items', op: 'select', columns: 'code, (select 1)' }],
    [{ table: 'items', op: 'select', filters: [['eq', 'code" or true --', 'x']] }],
    [{ table: 'items', op: 'delete' }],
  ])('%j ถูกปฏิเสธ', async (q) => {
    expect((await query('boss', q)).status).toBe(400)
  })
  it('ค่าที่มีเครื่องหมายคำพูดเป็นแค่ข้อความ', async () => {
    expect((await query('boss', { table: 'items', op: 'select', filters: [['eq', 'code', "x' or '1'='1"]] })).data).toEqual([])
  })
})

describe('LINE และสำรองข้อมูล', () => {
  const env = { CRON_KEY: 'k', LINE_CHANNEL_SECRET: 's' }
  const sent: any[] = []
  const post = async (body: unknown, headers: Record<string, string>) => {
    const res = await handleLine(new Request('http://x/api/line', { method: 'POST', headers, body: JSON.stringify(body) }), db, env, async (path, msg) => { sent.push([path, msg]); return '' })
    return { status: res.status, ...(await res.json() as any) }
  }
  it('ไม่มีรหัสหรือลายเซ็นผิดถูกปฏิเสธ', async () => {
    expect((await post({}, {})).status).toBe(401)
    expect((await post({ events: [] }, { 'x-line-signature': 'bad' })).status).toBe(401)
  })
  it('เชื่อมกลุ่ม ส่งสรุป และไม่แจ้งด่วนซ้ำ', async () => {
    const body = { events: [{ type: 'join', source: { groupId: 'G1' } }] }
    await post(body, { 'x-line-signature': createHmac('sha256', 's').update(JSON.stringify(body)).digest('base64') })
    expect((await post({}, { 'x-cron-key': 'k' })).groups).toBe(1)
    const daily = sent.at(-1)[1].messages[0]
    expect(daily.altText).toContain('สรุปวันนี้')
    expect(daily.contents.footer.contents[0].action.uri).toBe('https://barcheck-flame.vercel.app/?openExternalBrowser=1')
    await query('boss', { table: 'items', op: 'insert', values: { code: 'Z0', grp: 'BEER', name: 'Gone', soh: 0 } })
    expect((await post({ type: 'urgent' }, { 'x-cron-key': 'k' })).sent).toBe(1)
    expect(JSON.stringify(sent.at(-1)[1].messages[0])).toContain('Gone')
    expect((await post({ type: 'urgent' }, { 'x-cron-key': 'k' })).sent).toBe(0)
  })
  it('สำรองแล้วเฉพาะแอดมินเปิดได้ และไม่มีรหัสผ่านในไฟล์', async () => {
    const { file } = await post({ type: 'backup' }, { 'x-cron-key': 'k' })
    expect((await call('boss', { action: 'backupList' })).data).toEqual([{ name: file }])
    const content = (await call('boss', { action: 'backupGet', name: file })).data
    expect(JSON.parse(content).items.length).toBe(2)
    expect(content).not.toContain('$2a$')
    expect((await call('sam', { action: 'backupList' })).status).toBe(403)
  })
})

describe('อัปเดตเอง', () => {
  it('ตัวเลขเวอร์ชันเปลี่ยนเมื่อมีการบันทึก ไม่เปลี่ยนเมื่อแค่อ่าน และต้องล็อกอิน', async () => {
    const read = async () => { await pgl.query('select pg_stat_force_next_flush()'); return (await call('boss', { action: 'version' })).data as string }
    await read()
    const before = await read()
    await query('boss', { table: 'items', op: 'select' })
    expect(await read()).toBe(before)
    await query('boss', { table: 'items', op: 'insert', values: { code: 'V1', grp: 'BEER', name: 'Version' } })
    expect(await read()).not.toBe(before)
    expect((await call('nobody', { action: 'version' })).status).toBe(401)
  })
})
