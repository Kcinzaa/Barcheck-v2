// Edge Function: line-alerts — ส่งสรุปงานค้างประจำวันเข้ากลุ่ม LINE
// 1) รับ webhook จาก LINE: เมื่อเชิญบัญชีเข้ากลุ่ม จะจำรหัสกลุ่มไว้ (เอาออกจากกลุ่มก็ลืม)
// 2) ถูกเรียกจากตัวตั้งเวลาใน Supabase (มีรหัส x-cron-key) แล้วส่งสรุปเข้ากลุ่มที่จำไว้
//    body {"type":"urgent"} = แจ้งด่วนเฉพาะเรื่องใหม่ (ของหมดคลัง / Book ค้างเกินวัน)
//    body {"type":"backup"} = สำรองข้อมูลทุกตารางเป็นไฟล์ใน Storage bucket "backups" (เก็บ 30 วัน)
//    สองแบบหลังต้องรัน supabase/migration_auto.sql
//
// วิธีติดตั้ง: Edge Functions → Deploy a new function → Via Editor → ตั้งชื่อ line-alerts → วางโค้ดทั้งไฟล์ → Deploy
//   ฟังก์ชัน → Settings → ปิด "Verify JWT" (โค้ดตรวจผู้เรียกเองด้วยลายเซ็นของ LINE หรือรหัส cron)
//   Edge Functions → Secrets → เพิ่ม LINE_TOKEN, LINE_CHANNEL_SECRET, CRON_KEY
//   (ถ้าขึ้นว่าขาดคีย์ฐานข้อมูล เพิ่ม SECRET_KEY เหมือนฟังก์ชัน admin-users)
import { createClient } from 'jsr:@supabase/supabase-js@2'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function line(path: string, body: unknown) {
  const res = await fetch('https://api.line.me/v2/bot/message/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + Deno.env.get('LINE_TOKEN') },
    body: JSON.stringify(body),
  })
  return res.ok ? '' : `LINE ${res.status}: ${await res.text()}`
}

/** ตรวจว่า webhook มาจาก LINE จริง (HMAC-SHA256 ของเนื้อหาด้วย channel secret) */
async function fromLine(raw: string, signature: string) {
  const secret = Deno.env.get('LINE_CHANNEL_SECRET')
  if (!secret) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  try {
    return await crypto.subtle.verify('HMAC', key, Uint8Array.from(atob(signature), (c) => c.charCodeAt(0)), new TextEncoder().encode(raw))
  } catch { return false }
}

// openExternalBrowser=1: เปิดในเบราว์เซอร์ของเครื่อง (ที่ล็อกอินค้างไว้) แทนเบราว์เซอร์ใน LINE
const appUrl = () => (Deno.env.get('APP_URL') || 'https://barcheck-flame.vercel.app') + '/?openExternalBrowser=1'

const text = (t: string, o: Record<string, unknown> = {}) => ({ type: 'text', text: t, wrap: true, ...o })
const box = (layout: string, contents: unknown[], o: Record<string, unknown> = {}) => ({ type: 'box', layout, contents, ...o })
/** ตัวเลขใหญ่: เขียวเมื่อเป็น 0, สีเตือนเมื่อมีเรื่องค้าง */
const stat = (n: number, label: string, warn: string) => box('vertical', [
  text(String(n), { size: 'xxl', weight: 'bold', align: 'center', color: n ? warn : '#15803d' }),
  text(label, { size: 'xxs', align: 'center', color: '#64748b' }),
], { flex: 1, backgroundColor: '#f1f7fa', cornerRadius: '12px', paddingAll: '10px' })
const section = (title: string, lines: string[], color: string) => box('vertical', [
  text(title, { size: 'sm', weight: 'bold', color }),
  ...lines.slice(0, 12).map((l) => box('horizontal', [text('●', { size: 'xxs', color, flex: 0, gravity: 'center' }), text(l, { size: 'sm', color: '#1e293b', flex: 1 })], { spacing: 'md' })),
  ...(lines.length > 12 ? [text(`และอีก ${lines.length - 12} รายการ`, { size: 'xs', color: '#64748b' })] : []),
], { spacing: 'sm' })

function card(title: string, sub: string, headColor: string, body: unknown[], altText: string) {
  return {
    type: 'flex',
    altText: altText.slice(0, 400),
    contents: {
      type: 'bubble',
      size: 'mega',
      header: box('vertical', [text('BARCHECK · KATATHANI', { size: 'xxs', weight: 'bold', color: '#ffffffb3' }), text(title, { size: 'xl', weight: 'bold', color: '#ffffff' }), text(sub, { size: 'xs', color: '#ffffffcc' })], { backgroundColor: headColor, paddingAll: '18px', spacing: 'xs' }),
      body: box('vertical', body, { spacing: 'lg', paddingAll: '18px' }),
      footer: box('vertical', [{ type: 'button', style: 'primary', color: '#0a8fa8', height: 'sm', action: { type: 'uri', label: 'เปิด Barcheck', uri: appUrl() } }], { paddingAll: '14px' }),
    },
  }
}

const thaiToday = () => new Date().toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

async function summary(db: any) {
  const today = bkkToday()
  const must = <T>(r: { error: { message: string } | null } & T) => { if (r.error) throw new Error(r.error.message); return r }
  const bars = must<any>(await db.from('bars').select('id,name').order('sort')).data as { id: string; name: string }[]
  // นับทีละบาร์ จะได้ไม่ติดเพดาน 1,000 แถว
  const checked = await Promise.all(bars.map(async (b) => must<any>(await db.from('barchecks').select('id', { count: 'exact', head: true }).eq('bar_id', b.id).eq('check_date', today)).count || 0))
  const todo = bars.filter((_, i) => !checked[i])
  const books = must<any>(await db.from('transfer_books').select('bar_id').eq('status', 'booked')).data as { bar_id: string }[]
  const out = must<any>(await db.from('items').select('code', { count: 'exact', head: true }).eq('active', true).lte('soh', 0)).count || 0
  const low = must<any>(await db.from('items').select('code', { count: 'exact', head: true }).eq('active', true).gt('soh', 0).lt('soh', 10)).count || 0

  const waiting = bars.map((b) => ({ b, n: books.filter((k) => k.bar_id === b.id).length })).filter((x) => x.n)
  return card('สรุปประจำวัน', thaiToday(), '#07768f', [
    box('horizontal', [stat(todo.length, 'บาร์ยังไม่เช็ค', '#c2410c'), stat(books.length, 'Book ค้างรับ', '#c2410c'), stat(out, 'ของหมดคลัง', '#dc2626')], { spacing: 'sm' }),
    todo.length ? section('ยังไม่เช็คสต็อก', todo.map((b) => b.name), '#c2410c') : text('✓ เช็คสต็อกครบทุกบาร์แล้ว', { size: 'sm', weight: 'bold', color: '#15803d' }),
    ...(waiting.length ? [{ type: 'separator' }, section('Book ค้างเซ็นรับ', waiting.map((x) => `${x.b.name}  ${x.n} ใบ`), '#a16207')] : []),
    { type: 'separator' },
    text(`คลังกลาง: หมด ${out} รายการ · ใกล้หมด ${low} รายการ`, { size: 'xs', color: '#64748b' }),
  ], `Barcheck สรุปวันนี้: ยังไม่เช็ค ${todo.length} บาร์ · Book ค้าง ${books.length} · ของหมด ${out}`)
}

const bkkToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })

/** ดึงครบทุกแถว (Supabase ให้ครั้งละไม่เกิน 1,000) */
async function all(db: any, table: string, key: string, filter: (q: any) => any = (q) => q, cols = '*') {
  const out: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(db.from(table).select(cols)).order(key).range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...data)
    if (data.length < 1000) return out
  }
}

/** แจ้งเฉพาะเรื่องที่ยังไม่เคยแจ้ง · เรื่องที่แก้แล้วจะถูกลืม เพื่อให้แจ้งใหม่ได้ถ้าเกิดอีก */
async function urgent(db: any, targets: { group_id: string }[]) {
  const [items, books, bars, done] = await Promise.all([
    all(db, 'items', 'code', (q) => q.eq('active', true).lte('soh', 0), 'code,name'),
    all(db, 'transfer_books', 'id', (q) => q.eq('status', 'booked').lt('book_date', bkkToday()), 'id,bar_id,ref_no,book_date'),
    all(db, 'bars', 'id', (q) => q, 'id,name'),
    all(db, 'line_alerted', 'key', (q) => q, 'key'),
  ])
  const barName = new Map(bars.map((b: any) => [b.id, b.name]))
  const now = [
    ...items.map((i: any) => ({ key: 'out:' + i.code, kind: 'out', line: i.name })),
    ...books.map((k: any) => ({ key: 'book:' + k.id, kind: 'book', line: `${barName.get(k.bar_id) ?? k.bar_id} ${k.ref_no} (${k.book_date.split('-').reverse().join('/')})` })),
  ]
  const before = new Set<string>(done.map((d: any) => d.key))
  const current = new Set(now.map((n) => n.key))
  const gone = [...before].filter((k) => !current.has(k))
  for (let i = 0; i < gone.length; i += 100) await db.from('line_alerted').delete().in('key', gone.slice(i, i + 100))

  const fresh = now.filter((n) => !before.has(n.key))
  if (!fresh.length) return json({ ok: true, sent: 0 })
  const outs = fresh.filter((f) => f.kind === 'out').map((f) => f.line)
  const lates = fresh.filter((f) => f.kind === 'book').map((f) => f.line)
  const message = card('แจ้งด่วน', thaiToday(), '#b45309', [
    ...(outs.length ? [section(`ของหมดคลังกลาง ${outs.length} รายการ`, outs, '#dc2626')] : []),
    ...(outs.length && lates.length ? [{ type: 'separator' }] : []),
    ...(lates.length ? [section(`Book ค้างเซ็นรับข้ามวัน ${lates.length} ใบ`, lates, '#a16207')] : []),
  ], `Barcheck แจ้งด่วน: ของหมด ${outs.length} รายการ · Book ค้าง ${lates.length} ใบ`)
  const failed: string[] = []
  for (const t of targets) { const e = await line('push', { to: t.group_id, messages: [message] }); if (e) failed.push(e) }
  if (failed.length === targets.length) return json({ error: failed.join(' | ') }, 502)
  const { error } = await db.from('line_alerted').upsert(fresh.map((f) => ({ key: f.key })))
  if (error) throw new Error(error.message)
  return json({ ok: true, sent: fresh.length })
}

const TABLES = [['bars', 'id'], ['profiles', 'id'], ['items', 'code'], ['requisitions', 'id'], ['barchecks', 'id'], ['stock_movements', 'id'], ['bar_reports', 'id'], ['produce_reports', 'id'], ['transfer_books', 'id'], ['requisition_signatures', 'batch_id'], ['audit_log', 'id'], ['item_barcodes', 'barcode'], ['par_settings', 'id']]

async function backup(db: any) {
  const out: Record<string, unknown> = { exported_at: new Date().toISOString() }
  const failed: string[] = []
  for (const [t, key] of TABLES) {
    try { out[t] = await all(db, t, key) } catch (e) { failed.push((e as Error).message) }
  }
  const bucket = db.storage.from('backups')
  const name = bkkToday() + '.json'
  const { error } = await bucket.upload(name, JSON.stringify(out), { contentType: 'application/json', upsert: true })
  if (error) return json({ error: error.message }, 500)
  const { data: files } = await bucket.list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } })
  const old = (files || []).map((f: any) => f.name).filter((n: string) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).slice(30)
  if (old.length) await bucket.remove(old)
  return json({ ok: !failed.length, file: name, failed }, failed.length ? 207 : 200)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)
  const url = Deno.env.get('SUPABASE_URL')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SECRET_KEY')
  if (!url || !service) return json({ error: 'ไม่มี SECRET_KEY' }, 500)
  const db = createClient(url, service)
  const raw = await req.text()

  const signature = req.headers.get('x-line-signature')
  if (signature) {
    if (!(await fromLine(raw, signature))) return json({ error: 'bad signature' }, 401)
    for (const ev of JSON.parse(raw).events || []) {
      const group = ev.source?.groupId
      if (!group) continue
      if (ev.type === 'leave') await db.from('line_targets').delete().eq('group_id', group)
      // เข้ากลุ่ม หรือมีคนพิมพ์ "เชื่อมต่อ" (กรณีเชิญเข้ากลุ่มไว้ก่อนแล้ว)
      else if (ev.type === 'join' || (ev.type === 'message' && ev.message?.text?.trim() === 'เชื่อมต่อ')) {
        const { error } = await db.from('line_targets').upsert({ group_id: group })
        const text = error ? 'เชื่อมต่อไม่สำเร็จ: ' + error.message : 'เชื่อมต่อ Barcheck แล้ว จะส่งสรุปงานค้างเข้ากลุ่มนี้ทุกวัน'
        if (ev.replyToken) await line('reply', { replyToken: ev.replyToken, messages: [{ type: 'text', text }] })
      }
    }
    return json({ ok: true })
  }

  const cron = Deno.env.get('CRON_KEY')
  if (!cron || req.headers.get('x-cron-key') !== cron) return json({ error: 'unauthorized' }, 401)
  try {
    let type = ''
    try { type = JSON.parse(raw || '{}').type || '' } catch { /* ไม่ใช่ JSON = สรุปประจำวัน */ }
    if (type === 'backup') return await backup(db)
    const { data: targets, error } = await db.from('line_targets').select('group_id')
    if (error) throw new Error(error.message)
    if (!targets?.length) return json({ error: 'ยังไม่มีกลุ่มที่เชื่อมต่อ' }, 409)
    if (type === 'urgent') return await urgent(db, targets)
    const message = await summary(db)
    const failed: string[] = []
    for (const t of targets) { const e = await line('push', { to: t.group_id, messages: [message] }); if (e) failed.push(e) }
    return failed.length ? json({ error: failed.join(' | ') }, 502) : json({ ok: true, groups: targets.length })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
