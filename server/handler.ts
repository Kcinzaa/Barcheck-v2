import { createHash, randomBytes } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { all, asUser, one, type Db } from './db.js'
import { BadRequest, buildQuery } from './query.js'

const COOKIE = 'bc_session'
const DAYS = 30
const MAX_FAILS = 8
const LOCK_MINUTES = 5
const USERNAME = /^[a-z0-9._-]{3,30}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const cookieOf = (req: Request) => req.headers.get('cookie')?.match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{64})`))?.[1]
const setCookie = (token: string, maxAge: number) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`

function reply(req: Request, status: number, body: unknown, cookie?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  if (cookie) headers['set-cookie'] = cookie
  let out: string | Uint8Array<ArrayBuffer> = JSON.stringify(body)
  // Vercel จำกัดขนาดคำตอบ — บีบอัดเมื่อใหญ่ (ไฟล์สำรอง, รายการที่มีลายเซ็น)
  if (out.length > 500_000 && /\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')) {
    out = new Uint8Array(gzipSync(out))
    headers['content-encoding'] = 'gzip'
  }
  return new Response(out, { status, headers })
}

const fail = (req: Request, status: number, message: string, cookie?: string) => reply(req, status, { error: { message } }, cookie)

interface User { id: string; email: string }

async function currentUser(db: Db, token: string | undefined): Promise<User | null> {
  if (!token) return null
  // ใช้งานอยู่ = ต่ออายุให้ (แท็บเล็ตที่บาร์ไม่ต้องล็อกอินบ่อย)
  const u = await one<User>(db,
    `update auth.sessions s set expires_at = now() + interval '${DAYS} days' from auth.users u
     where s.token_hash = $1 and s.expires_at > now() and u.id = s.user_id returning u.id, u.email`, [hash(token)])
  return u ?? null
}

async function signIn(db: Db, req: Request, body: any) {
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')
  if (!email || !password) return fail(req, 400, 'Invalid login credentials')

  const lock = await one(db, 'select 1 as locked from auth.login_attempts where email = $1 and locked_until > now()', [email])
  if (lock) return fail(req, 429, `ใส่รหัสผิดหลายครั้ง รอ ${LOCK_MINUTES} นาทีแล้วลองใหม่`)

  const user = await one<User>(db,
    `select id, email from auth.users where email = $1
     and case when encrypted_password <> '' then encrypted_password = crypt($2, encrypted_password) else false end`, [email, password])
  if (!user) {
    await db.tx([{
      text: `insert into auth.login_attempts (email, failed) values ($1, 1) on conflict (email) do update set
             failed = case when auth.login_attempts.failed + 1 >= ${MAX_FAILS} then 0 else auth.login_attempts.failed + 1 end,
             locked_until = case when auth.login_attempts.failed + 1 >= ${MAX_FAILS} then now() + interval '${LOCK_MINUTES} minutes' end`,
      params: [email],
    }])
    return fail(req, 401, 'Invalid login credentials')
  }

  const token = randomBytes(32).toString('hex')
  await db.tx([
    { text: 'delete from auth.login_attempts where email = $1', params: [email] },
    { text: 'delete from auth.sessions where expires_at < now()' },
    { text: `insert into auth.sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '${DAYS} days')`, params: [hash(token), user.id] },
  ])
  return reply(req, 200, { data: { user } }, setCookie(token, DAYS * 86400))
}

/** หน้า "ผู้ใช้งาน": แอดมินเพิ่มผู้ใช้ / ตั้งรหัสผ่านใหม่ (แทน Edge Function admin-users) */
async function admin(db: Db, req: Request, user: User, token: string, body: any) {
  const me = await one<{ role: string; active: boolean }>(db, 'select role, active from public.profiles where id = $1', [user.id])
  if (!me || me.role !== 'admin' || !me.active) return fail(req, 403, 'เฉพาะแอดมินเท่านั้น')
  const password = String(body.password ?? '')
  if (password.length < 6) return fail(req, 400, 'รหัสผ่านอย่างน้อย 6 ตัวอักษร')

  if (body.action === 'create') {
    const username = String(body.username ?? '').trim().toLowerCase()
    if (!USERNAME.test(username)) return fail(req, 400, 'ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-30 ตัว')
    if (!['staff', 'supervisor', 'admin'].includes(body.role)) return fail(req, 400, 'บทบาทไม่ถูกต้อง')
    const email = `${username}@barcheck.local`
    if (await one(db, 'select 1 as x from auth.users where email = $1 union select 1 from public.profiles where username = $2', [email, username])) {
      return fail(req, 400, 'ชื่อผู้ใช้นี้มีอยู่แล้ว')
    }
    const results = await db.tx([
      { text: "select set_config('app.uid', $1, true)", params: [user.id] },
      { text: "insert into auth.users (email, encrypted_password) values ($1, crypt($2, gen_salt('bf', 10)))", params: [email, password] },
      {
        text: 'update public.profiles set full_name = $2, role = $3, bar_id = $4 where id = (select id from auth.users where email = $1) returning id',
        params: [email, String(body.full_name || username), body.role, body.bar_id || null],
      },
    ])
    return reply(req, 200, { data: { ok: true, id: results[2][0].id } })
  }

  if (body.action === 'reset_password') {
    if (!UUID.test(String(body.id))) return fail(req, 400, 'ไม่พบผู้ใช้')
    const changed = await one(db, "update auth.users set encrypted_password = crypt($2, gen_salt('bf', 10)) where id = $1 returning id", [body.id, password])
    if (!changed) return fail(req, 400, 'ไม่พบผู้ใช้')
    await db.tx([{ text: 'delete from auth.sessions where user_id = $1 and token_hash <> $2', params: [body.id, hash(token)] }])
    return reply(req, 200, { data: { ok: true } })
  }
  return fail(req, 400, 'unknown action')
}

export async function handleDb(req: Request, db: Db): Promise<Response> {
  if (req.method !== 'POST') return fail(req, 405, 'method not allowed')
  // รับเฉพาะ JSON: ฟอร์มจากเว็บอื่นส่งแบบนี้พร้อมคุกกี้ไม่ได้
  if (!req.headers.get('content-type')?.startsWith('application/json')) return fail(req, 415, 'unsupported content type')
  let body: any
  try { body = await req.json() } catch { return fail(req, 400, 'ข้อมูลไม่ถูกต้อง') }

  try {
    if (body?.action === 'signIn') return await signIn(db, req, body)

    const token = cookieOf(req)
    if (body?.action === 'signOut') {
      if (token) await db.tx([{ text: 'delete from auth.sessions where token_hash = $1', params: [hash(token)] }])
      return reply(req, 200, { data: null }, setCookie('', 0))
    }

    const user = await currentUser(db, token)
    if (body?.action === 'session') {
      return reply(req, 200, { data: { user } }, user ? setCookie(token!, DAYS * 86400) : undefined)
    }
    if (!user) return fail(req, 401, 'กรุณาเข้าสู่ระบบใหม่')

    // ตัวเลขที่เพิ่มขึ้นทุกครั้งที่มีการเขียนตารางใน public (จากแอป, LINE หรือแก้ตรง) หน้าเว็บใช้ดูว่าต้องโหลดใหม่ไหม
    if (body.action === 'version') {
      const row = await one<{ v: string }>(db, "select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0)::text as v from pg_stat_user_tables where schemaname = 'public'")
      return reply(req, 200, { data: row!.v })
    }

    if (body.action === 'query') {
      const spec = body.query ?? {}
      const q = buildQuery(spec)
      if (!q) return reply(req, 200, { data: null })
      const [rows] = await asUser(db, user.id, [q])
      return reply(req, 200, { data: spec.op === 'select' ? rows[0].data : null })
    }

    if (body.action === 'updatePassword') {
      const password = String(body.password ?? '')
      if (password.length < 6) return fail(req, 400, 'Password should be at least 6 characters.')
      await db.tx([
        { text: "update auth.users set encrypted_password = crypt($2, gen_salt('bf', 10)) where id = $1", params: [user.id, password] },
        { text: 'delete from auth.sessions where user_id = $1 and token_hash <> $2', params: [user.id, hash(token!)] },
      ])
      return reply(req, 200, { data: null })
    }

    if (body.action === 'admin') return await admin(db, req, user, token!, body.body ?? {})

    if (body.action === 'backupList' || body.action === 'backupGet') {
      const me = await one(db, "select 1 as x from public.profiles where id = $1 and active and role = 'admin'", [user.id])
      if (!me) return fail(req, 403, 'เฉพาะแอดมินเท่านั้น')
      if (body.action === 'backupList') return reply(req, 200, { data: await all(db, 'select name from auth.backups order by name desc limit 30') })
      const file = await one<{ content: string }>(db, 'select content from auth.backups where name = $1', [String(body.name)])
      return file ? reply(req, 200, { data: file.content }) : fail(req, 404, 'ไม่พบไฟล์')
    }
    return fail(req, 400, 'unknown action')
  } catch (e) {
    const err = e as { message: string; code?: string }
    if (e instanceof BadRequest) return fail(req, 400, err.message)
    // error จาก Postgres (มี code) ส่งข้อความกลับเหมือน Supabase; อย่างอื่นไม่เปิดเผยรายละเอียด
    if (err.code) return fail(req, err.code === '42501' ? 403 : 400, err.message)
    console.error(e)
    return fail(req, 500, 'เซิร์ฟเวอร์ขัดข้อง ลองใหม่อีกครั้ง')
  }
}
