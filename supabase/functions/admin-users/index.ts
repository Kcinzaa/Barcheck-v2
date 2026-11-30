// Edge Function: admin-users
// ให้แอดมินเพิ่มผู้ใช้ / ตั้งรหัสผ่านใหม่ จากหน้า "ผู้ใช้งาน" ในแอป โดยไม่ต้องไปสร้างใน Supabase Dashboard
// ผู้ใช้ล็อกอินด้วย username + password เท่านั้น (ระบบแปลง username เป็นอีเมลภายในอัตโนมัติ ไม่มีการส่งอีเมลจริง)
//
// วิธีติดตั้ง: Supabase Dashboard → Edge Functions → Deploy a new function → Via Editor
//   ตั้งชื่อ  admin-users  แล้วลบโค้ดตัวอย่างทั้งหมด วางโค้ดทั้งไฟล์นี้ → Deploy
//   หลัง Deploy: เข้าฟังก์ชัน → Settings → ปิด "Verify JWT" (โค้ดนี้ตรวจผู้เรียกเองอยู่แล้วว่าเป็นแอดมิน)
//   ถ้าเรียกแล้วขึ้นว่าขาดคีย์: Edge Functions → Secrets → เพิ่ม SECRET_KEY (secret key ของโปรเจกต์)
//   และ PUBLISHABLE_KEY (publishable key) — คัดลอกจาก Project Settings → API Keys
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const emailOf = (username: string) => `${username.trim().toLowerCase()}@barcheck.local`
const USERNAME = /^[a-z0-9._-]{3,30}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  // รองรับทั้งชื่อคีย์แบบเก่า (anon / service_role) และแบบใหม่ (publishable / secret)
  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('PUBLISHABLE_KEY')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SECRET_KEY')
  if (!url || !anon || !service) {
    return json({ error: 'ฟังก์ชันยังไม่มีคีย์ที่ต้องใช้: ' + [!url && 'SUPABASE_URL', !anon && 'PUBLISHABLE_KEY', !service && 'SECRET_KEY'].filter(Boolean).join(', ') + ' — เพิ่มที่ Edge Functions → Secrets' }, 500)
  }

  // 1) ต้องเป็นผู้ที่ล็อกอินอยู่ และเป็นแอดมินที่ยังใช้งานได้
  const token = req.headers.get('Authorization') ?? ''
  const caller = createClient(url, anon, { global: { headers: { Authorization: token } } })
  const { data: who } = await caller.auth.getUser()
  if (!who.user) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401)

  const admin = createClient(url, service)
  const { data: me } = await admin.from('profiles').select('role, active').eq('id', who.user.id).single()
  if (!me || me.role !== 'admin' || !me.active) return json({ error: 'เฉพาะแอดมินเท่านั้น' }, 403)

  // 2) ทำตามคำสั่ง
  let body: Record<string, any>
  try { body = await req.json() } catch { return json({ error: 'ข้อมูลไม่ถูกต้อง' }, 400) }

  if (body.action === 'create') {
    const username = String(body.username ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    if (!USERNAME.test(username)) return json({ error: 'ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-30 ตัว' }, 400)
    if (password.length < 6) return json({ error: 'รหัสผ่านอย่างน้อย 6 ตัวอักษร' }, 400)
    if (!['staff', 'supervisor', 'admin'].includes(body.role)) return json({ error: 'บทบาทไม่ถูกต้อง' }, 400)

    const { data: created, error } = await admin.auth.admin.createUser({ email: emailOf(username), password, email_confirm: true })
    if (error || !created.user) return json({ error: error?.message?.includes('already') ? 'ชื่อผู้ใช้นี้มีอยู่แล้ว' : (error?.message ?? 'สร้างผู้ใช้ไม่สำเร็จ') }, 400)

    // trigger ใน schema สร้างแถว profiles ให้แล้ว → ใส่ชื่อ/บทบาท/บาร์
    const { error: perr } = await admin.from('profiles')
      .update({ full_name: String(body.full_name ?? username), role: body.role, bar_id: body.bar_id || null })
      .eq('id', created.user.id)
    if (perr) return json({ error: perr.message }, 400)
    return json({ ok: true, id: created.user.id })
  }

  if (body.action === 'reset_password') {
    const password = String(body.password ?? '')
    if (password.length < 6) return json({ error: 'รหัสผ่านอย่างน้อย 6 ตัวอักษร' }, 400)
    const { error } = await admin.auth.admin.updateUserById(String(body.id), { password })
    if (error) return json({ error: error.message }, 400)
    return json({ ok: true })
  }

  return json({ error: 'unknown action' }, 400)
})
