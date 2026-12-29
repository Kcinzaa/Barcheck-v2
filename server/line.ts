/** ส่งสรุปงานค้างเข้า LINE + สำรองข้อมูลรายคืน (แทน Edge Function line-alerts) */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { all, one, type Db } from './db.js'
import { TABLES } from './schema.js'

export interface LineEnv { LINE_TOKEN?: string; LINE_CHANNEL_SECRET?: string; CRON_KEY?: string; APP_URL?: string }
type Send = (path: 'push' | 'reply', body: unknown) => Promise<string>

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const bkkToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })
const thai = (d: string) => d.split('-').reverse().join('/')
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export const lineSender = (env: LineEnv): Send => async (path, body) => {
  const res = await fetch('https://api.line.me/v2/bot/message/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.LINE_TOKEN },
    body: JSON.stringify(body),
  })
  return res.ok ? '' : `LINE ${res.status}: ${await res.text()}`
}

// การ์ด Flex ของ LINE
const text = (t: string, o: Record<string, unknown> = {}) => ({ type: 'text', text: t, wrap: true, ...o })
const box = (layout: string, contents: unknown[], o: Record<string, unknown> = {}) => ({ type: 'box', layout, contents, ...o })
const line = { type: 'separator' }
/** ตัวเลขใหญ่: เขียวเมื่อเป็น 0, สีเตือนเมื่อมีเรื่องค้าง */
const stat = (n: number, label: string, warn: string) => box('vertical', [
  text(String(n), { size: 'xxl', weight: 'bold', align: 'center', color: n ? warn : '#15803d' }),
  text(label, { size: 'xxs', align: 'center', color: '#64748b' }),
], { flex: 1, backgroundColor: '#f1f7fa', cornerRadius: '12px', paddingAll: '10px' })
const section = (title: string, rows: string[], color: string) => box('vertical', [
  text(title, { size: 'sm', weight: 'bold', color }),
  ...rows.slice(0, 12).map((r) => box('horizontal', [text('●', { size: 'xxs', color, flex: 0, gravity: 'center' }), text(r, { size: 'sm', color: '#1e293b', flex: 1 })], { spacing: 'md' })),
  ...(rows.length > 12 ? [text(`และอีก ${rows.length - 12} รายการ`, { size: 'xs', color: '#64748b' })] : []),
], { spacing: 'sm' })

function card(env: LineEnv, title: string, headColor: string, body: unknown[], altText: string) {
  const date = new Date().toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  // openExternalBrowser=1: เปิดในเบราว์เซอร์ของเครื่อง (ที่ล็อกอินค้างไว้) แทนเบราว์เซอร์ใน LINE
  const uri = (env.APP_URL || 'https://barcheck-flame.vercel.app') + '/?openExternalBrowser=1'
  return {
    type: 'flex',
    altText: altText.slice(0, 400),
    contents: {
      type: 'bubble',
      size: 'mega',
      header: box('vertical', [text('BARCHECK · KATATHANI', { size: 'xxs', weight: 'bold', color: '#ffffffb3' }), text(title, { size: 'xl', weight: 'bold', color: '#ffffff' }), text(date, { size: 'xs', color: '#ffffffcc' })], { backgroundColor: headColor, paddingAll: '18px', spacing: 'xs' }),
      body: box('vertical', body, { spacing: 'lg', paddingAll: '18px' }),
      footer: box('vertical', [{ type: 'button', style: 'primary', color: '#0a8fa8', height: 'sm', action: { type: 'uri', label: 'เปิด Barcheck', uri } }], { paddingAll: '14px' }),
    },
  }
}

async function summary(db: Db, env: LineEnv) {
  const today = bkkToday()
  const bars = await all<{ id: string; name: string; checked: boolean }>(db,
    'select id, name, exists (select 1 from public.barchecks c where c.bar_id = b.id and c.check_date = $1) as checked from public.bars b order by sort', [today])
  const books = await all<{ bar_id: string }>(db, "select bar_id from public.transfer_books where status = 'booked'")
  const stock = (await one<{ out: number; low: number }>(db,
    'select count(*) filter (where soh <= 0)::int as out, count(*) filter (where soh > 0 and soh < 10)::int as low from public.items where active'))!
  const todo = bars.filter((b) => !b.checked)
  const waiting = bars.map((b) => ({ b, n: books.filter((k) => k.bar_id === b.id).length })).filter((x) => x.n)
  return card(env, 'สรุปประจำวัน', '#07768f', [
    box('horizontal', [stat(todo.length, 'บาร์ยังไม่เช็ค', '#c2410c'), stat(books.length, 'Book ค้างรับ', '#c2410c'), stat(stock.out, 'ของหมดคลัง', '#dc2626')], { spacing: 'sm' }),
    todo.length ? section('ยังไม่เช็คสต็อก', todo.map((b) => b.name), '#c2410c') : text('✓ เช็คสต็อกครบทุกบาร์แล้ว', { size: 'sm', weight: 'bold', color: '#15803d' }),
    ...(waiting.length ? [line, section('Book ค้างเซ็นรับ', waiting.map((x) => `${x.b.name}  ${x.n} ใบ`), '#a16207')] : []),
    line,
    text(`คลังกลาง: หมด ${stock.out} รายการ · ใกล้หมด ${stock.low} รายการ`, { size: 'xs', color: '#64748b' }),
  ], `Barcheck สรุปวันนี้: ยังไม่เช็ค ${todo.length} บาร์ · Book ค้าง ${books.length} · ของหมด ${stock.out}`)
}

/** แจ้งเฉพาะเรื่องที่ยังไม่เคยแจ้ง · เรื่องที่แก้แล้วจะถูกลืม เพื่อให้แจ้งใหม่ได้ถ้าเกิดอีก */
async function urgent(db: Db, env: LineEnv, targets: { group_id: string }[], send: Send) {
  const items = await all<{ code: string; name: string }>(db, 'select code, name from public.items where active and soh <= 0 order by code')
  const books = await all<{ id: string; ref_no: string; book_date: string; bar: string }>(db,
    `select k.id, k.ref_no, to_char(k.book_date, 'YYYY-MM-DD') as book_date, b.name as bar from public.transfer_books k
     join public.bars b on b.id = k.bar_id where k.status = 'booked' and k.book_date < $1 order by k.id`, [bkkToday()])
  const now = [
    ...items.map((i) => ({ key: 'out:' + i.code, kind: 'out', line: i.name })),
    ...books.map((k) => ({ key: 'book:' + k.id, kind: 'book', line: `${k.bar} ${k.ref_no} (${thai(k.book_date)})` })),
  ]
  await db.tx([{ text: 'delete from public.line_alerted where key not in (select jsonb_array_elements_text($1::jsonb))', params: [JSON.stringify(now.map((n) => n.key))] }])
  const before = new Set((await all<{ key: string }>(db, 'select key from public.line_alerted')).map((d) => d.key))
  const fresh = now.filter((n) => !before.has(n.key))
  if (!fresh.length) return json({ ok: true, sent: 0 })

  const outs = fresh.filter((f) => f.kind === 'out').map((f) => f.line)
  const lates = fresh.filter((f) => f.kind === 'book').map((f) => f.line)
  const message = card(env, 'แจ้งด่วน', '#b45309', [
    ...(outs.length ? [section(`ของหมดคลังกลาง ${outs.length} รายการ`, outs, '#dc2626')] : []),
    ...(outs.length && lates.length ? [line] : []),
    ...(lates.length ? [section(`Book ค้างเซ็นรับข้ามวัน ${lates.length} ใบ`, lates, '#a16207')] : []),
  ], `Barcheck แจ้งด่วน: ของหมด ${outs.length} รายการ · Book ค้าง ${lates.length} ใบ`)
  const failed: string[] = []
  for (const t of targets) { const e = await send('push', { to: t.group_id, messages: [message] }); if (e) failed.push(e) }
  if (failed.length === targets.length) return json({ error: failed.join(' | ') }, 502)
  await db.tx([{ text: 'insert into public.line_alerted (key) select jsonb_array_elements_text($1::jsonb) on conflict do nothing', params: [JSON.stringify(fresh.map((f) => f.key))] }])
  return json({ ok: true, sent: fresh.length })
}

/** สำรองทุกตารางเป็นไฟล์ JSON ในฐานข้อมูล เก็บ 30 วัน (รหัสผ่านไม่อยู่ในไฟล์) */
async function backup(db: Db) {
  const out: Record<string, unknown> = { exported_at: new Date().toISOString() }
  for (const [table, key] of Object.entries(TABLES)) {
    out[table] = (await one(db, `select coalesce(json_agg(t order by t."${key}"), '[]'::json) as data from public."${table}" t`))!.data
  }
  const name = bkkToday() + '.json'
  await db.tx([
    { text: 'insert into auth.backups (name, content) values ($1, $2) on conflict (name) do update set content = excluded.content, created_at = now()', params: [name, JSON.stringify(out)] },
    { text: 'delete from auth.backups where name not in (select name from auth.backups order by name desc limit 30)' },
  ])
  return json({ ok: true, file: name })
}

export async function handleLine(req: Request, db: Db, env: LineEnv, send: Send = lineSender(env)): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)
  const raw = await req.text()
  try {
    const signature = req.headers.get('x-line-signature')
    if (signature) {
      const secret = env.LINE_CHANNEL_SECRET
      if (!secret || !same(createHmac('sha256', secret).update(raw).digest('base64'), signature)) return json({ error: 'bad signature' }, 401)
      for (const ev of JSON.parse(raw).events || []) {
        const group = ev.source?.groupId
        if (!group) continue
        if (ev.type === 'leave') await db.tx([{ text: 'delete from public.line_targets where group_id = $1', params: [group] }])
        // เข้ากลุ่ม หรือมีคนพิมพ์ "เชื่อมต่อ" (กรณีเชิญเข้ากลุ่มไว้ก่อนแล้ว)
        else if (ev.type === 'join' || (ev.type === 'message' && ev.message?.text?.trim() === 'เชื่อมต่อ')) {
          await db.tx([{ text: 'insert into public.line_targets (group_id) values ($1) on conflict do nothing', params: [group] }])
          if (ev.replyToken) await send('reply', { replyToken: ev.replyToken, messages: [{ type: 'text', text: 'เชื่อมต่อ Barcheck แล้ว จะส่งสรุปงานค้างเข้ากลุ่มนี้ทุกวัน' }] })
        }
      }
      return json({ ok: true })
    }

    if (!env.CRON_KEY || !same(req.headers.get('x-cron-key') ?? '', env.CRON_KEY)) return json({ error: 'unauthorized' }, 401)
    let type = ''
    try { type = JSON.parse(raw || '{}').type || '' } catch { /* ไม่ใช่ JSON = สรุปประจำวัน */ }
    if (type === 'backup') return await backup(db)
    const targets = await all<{ group_id: string }>(db, 'select group_id from public.line_targets')
    if (!targets.length) return json({ ok: true, sent: 0, note: 'ยังไม่มีกลุ่มที่เชื่อมต่อ' })
    if (type === 'urgent') return await urgent(db, env, targets, send)
    const message = await summary(db, env)
    const failed: string[] = []
    for (const t of targets) { const e = await send('push', { to: t.group_id, messages: [message] }); if (e) failed.push(e) }
    return failed.length ? json({ error: failed.join(' | ') }, 502) : json({ ok: true, groups: targets.length })
  } catch (e) {
    console.error(e)
    return json({ error: (e as Error).message }, 500)
  }
}
