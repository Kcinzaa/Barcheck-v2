/** ลองทั้งระบบในเครื่องโดยไม่ต้องมี Neon: npm run build แล้ว npx vite-node scripts/dev-local.ts
    ข้อมูลอยู่ในหน่วยความจำ · บัญชีทดสอบ: boss / local-test-1 (ใช้ได้เฉพาะเครื่องนี้) */
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import type { Db } from '../server/db'
import { handleDb } from '../server/handler'
import { SQL_FILES } from '../server/schema'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const pgl = new PGlite({ extensions: { pgcrypto } })
for (const file of SQL_FILES) await pgl.exec(readFileSync(file, 'utf8'))
await pgl.query("insert into auth.users (email, encrypted_password) values ('boss@barcheck.local', crypt('local-test-1', gen_salt('bf', 10)))")
await pgl.query("update profiles set role = 'admin', full_name = 'ทดสอบ' where username = 'boss'")
await pgl.query("insert into items (code, grp, name, unit, size, cost, price, soh) values ('201105', 'BEER', 'CORONA EXTRA BTL 330ML', 'Btl', 1, 52, 180, 240), ('201081', 'SPIRITS', 'ABSOLUT BLUE VODKA', '23 oz/Btl', 23, 790, 2900, 64)")
const db: Db = { tx: (queries) => pgl.transaction(async (tx) => { const out: any[][] = []; for (const q of queries) out.push((await tx.query(q.text, q.params)).rows as any[]); return out }) }

const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' }
createServer(async (req, res) => {
  const path = new URL(req.url!, 'http://localhost').pathname
  if (path === '/api/db') {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c)
    const out = await handleDb(new Request('http://localhost' + path, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }), db)
    res.writeHead(out.status, Object.fromEntries(out.headers))
    return res.end(Buffer.from(await out.arrayBuffer()))
  }
  let file = join('dist', normalize(path).replace(/^([.][.][/\\])+/, ''))
  if (!existsSync(file) || !statSync(file).isFile()) file = join('dist', 'index.html')
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
}).listen(5231, '127.0.0.1', () => console.log('http://localhost:5231'))
