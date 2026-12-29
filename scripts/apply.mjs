// สร้างโครงสร้างฐานข้อมูลใน Neon (ครั้งเดียว): vercel env run -- node scripts/apply.mjs
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { SQL_FILES } from '../server/schema.ts'

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
if (!url) throw new Error('ไม่มี DATABASE_URL')
const db = new pg.Client({ connectionString: url })
await db.connect()
try {
  const found = await db.query("select to_regclass('public.profiles') as t")
  if (found.rows[0].t) throw new Error('ฐานข้อมูลนี้มีตาราง profiles อยู่แล้ว — ไม่ทำอะไร')
  await db.query('begin')
  for (const file of SQL_FILES) {
    await db.query(readFileSync(new URL('../' + file, import.meta.url), 'utf8'))
    console.log('✓', file)
  }
  await db.query('commit')
} catch (e) {
  await db.query('rollback').catch(() => {})
  throw e
} finally {
  await db.end()
}
