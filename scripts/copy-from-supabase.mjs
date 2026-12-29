// คัดลอกข้อมูลจริงจาก Supabase ไป Neon (รวมรหัสผ่านที่เข้ารหัสแล้ว พนักงานใช้รหัสเดิมได้)
// Supabase ถูกอ่านอย่างเดียว · รันเองในเครื่อง:
//   $env:SUPABASE_DB_URL = '...'   (Supabase → Connect → Session pooler)
//   vercel.cmd env run -e preview -- node scripts/copy-from-supabase.mjs            (ครั้งแรก)
//   vercel.cmd env run -e preview -- node scripts/copy-from-supabase.mjs --replace  (คัดลอกทับอีกรอบตอนสลับจริง)
import pg from 'pg'

const source = process.env.SUPABASE_DB_URL
const target = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
if (!source || !target) throw new Error('ต้องมี SUPABASE_DB_URL และ DATABASE_URL')
// ไม่พิมพ์ตัวลิงก์ออกมาในข้อความผิดพลาด เพราะมีรหัสผ่านอยู่
if (source.includes('YOUR-PASSWORD')) throw new Error('ยังไม่ได้แทน [YOUR-PASSWORD] ในลิงก์ด้วยรหัสฐานข้อมูลจริง')
const sourceHost = URL.canParse(source) ? new URL(source).hostname : ''
if (!sourceHost) throw new Error('อ่านลิงก์ Supabase ไม่ได้ — ตรวจว่าคัดลอกครบ และรหัสไม่มีอักขระอย่าง @ # / ?')
if (!/supabase\./.test(sourceHost)) throw new Error('SUPABASE_DB_URL ไม่ใช่ของ Supabase')
if (!/neon\.tech$/.test(new URL(target).hostname)) throw new Error('ปลายทางไม่ใช่ Neon')

// ลำดับตามความสัมพันธ์ของตาราง
const TABLES = ['public.bars', 'auth.users', 'public.profiles', 'public.items', 'public.requisitions', 'public.stock_movements', 'public.barchecks',
  'public.bar_reports', 'public.produce_reports', 'public.transfer_books', 'public.requisition_signatures', 'public.item_barcodes',
  'public.par_settings', 'public.audit_log', 'public.line_targets', 'public.line_alerted']
const USER_COLUMNS = ['id', 'email', 'encrypted_password', 'created_at']

const from = new pg.Client({ connectionString: source, ssl: { rejectUnauthorized: false } })
const to = new pg.Client({ connectionString: target })
try {
  await from.connect()
  await to.connect()
} catch (e) {
  console.error('ต่อฐานข้อมูลไม่ได้:', e.message)
  process.exit(1)
}

const columns = async (db, table) => (await db.query(
  `select column_name from information_schema.columns where table_schema = $1 and table_name = $2`, table.split('.'))).rows.map((r) => r.column_name)

try {
  // อ่านทั้งหมดจากภาพเดียวกัน ข้อมูลไม่เหลื่อมกันถ้ามีคนบันทึกระหว่างคัดลอก
  await from.query('begin transaction isolation level repeatable read read only')
  const existing = (await to.query('select count(*)::int as n from auth.users')).rows[0].n
  if (existing && !process.argv.includes('--replace')) throw new Error(`ปลายทางมีผู้ใช้อยู่แล้ว ${existing} คน — ใส่ --replace ถ้าต้องการลบของใน Neon แล้วคัดลอกใหม่`)

  await to.query('begin')
  await to.query(`truncate ${TABLES.join(', ')}, auth.sessions cascade`)
  for (const table of TABLES) await to.query(`alter table ${table} disable trigger user`)

  for (const table of TABLES) {
    const have = await columns(from, table)
    if (!have.length) { console.log('-', table, '(ไม่มีใน Supabase ข้าม)'); continue }
    const want = await columns(to, table)
    const cols = table === 'auth.users' ? USER_COLUMNS : have
    const missing = cols.filter((c) => !want.includes(c))
    if (missing.length) throw new Error(`${table}: Neon ไม่มีคอลัมน์ ${missing.join(', ')} — หยุดก่อน ไม่มีอะไรถูกบันทึก`)
    const list = cols.map((c) => `"${c}"`).join(', ')
    const { rows } = await from.query(`select coalesce(json_agg(t), '[]'::json)::text as data, count(*)::int as n from (select ${list} from ${table}) t`)
    await to.query(`insert into ${table} (${list}) select ${list} from json_populate_recordset(null::${table}, $1::json)`, [rows[0].data])
    const after = (await to.query(`select count(*)::int as n from ${table}`)).rows[0].n
    if (after !== rows[0].n) throw new Error(`${table}: จำนวนแถวไม่ตรง (${rows[0].n} → ${after})`)
    console.log('✓', table, rows[0].n, 'แถว')
  }

  for (const table of TABLES) await to.query(`alter table ${table} enable trigger user`)
  await to.query('commit')
  console.log('\nคัดลอกครบ จำนวนแถวตรงกันทุกตาราง')
} catch (e) {
  await to.query('rollback').catch(() => {})
  console.error('\nไม่สำเร็จ:', e.message)
  process.exitCode = 1
} finally {
  await from.end()
  await to.end()
}
