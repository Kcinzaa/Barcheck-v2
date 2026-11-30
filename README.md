# Barcheck · KATATHANI (React + Vite + Supabase)

เว็บที่ใช้งานจริง: **https://barcheck-flame.vercel.app**

## ทดสอบบนเครื่อง (โหมดเดโม ไม่ต้องมี Supabase)
```
npm install
npm run dev          # ใส่ VITE_DEMO=true ใน .env.local
```
บัญชีเดโม: admin/admin123 · super/super123 · staff1/staff123 · staff2/staff123

## เชื่อม Supabase
ผู้ใช้เข้าระบบด้วย **username + password** เท่านั้น ไม่ต้องใช้อีเมลจริง
(ระบบแปลง username เป็นรหัสภายใน `username@barcheck.local` ให้เอง ไม่มีการส่งเมล)

1. สร้างโปรเจกต์ที่ https://supabase.com (Region แนะนำ: Singapore)
2. **SQL Editor** → วางไฟล์ `supabase/setup.sql` ทั้งไฟล์ → Run
3. **Authentication → Sign In / Providers**: เปิด *Enable Email provider*, ปิด *Confirm email*, ปิด *Allow new users to sign up* (แล้วกด Save)
4. สร้างแอดมินคนแรก (ครั้งเดียว): Authentication → Users → Add user → Email `admin@barcheck.local` + รหัสผ่าน + ติ๊ก *Auto Confirm User*
5. SQL Editor: `update profiles set role = 'admin', full_name = 'ชื่อ-นามสกุล' where username = 'admin';`
6. Edge Functions → Deploy a new function → Via Editor → วางโค้ดจาก `supabase/functions/admin-users/index.ts` → Deploy
   แล้วเข้าฟังก์ชัน → Settings → ปิด *Verify JWT*
   (Supabase ตั้ง slug ให้เอง เช่น `swift-task` ดูได้จากตัวอย่าง curl ในหน้า Settings — นำไปใส่ `VITE_ADMIN_FN`)
7. สร้าง `.env.local`:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon หรือ publishable key>
   VITE_ADMIN_FN=<slug ของฟังก์ชัน>
   ```
8. เข้าระบบด้วย admin → ส่วนผู้ดูแล → แท็บ "ผู้ใช้งาน" → เพิ่มผู้ใช้ / ตั้งรหัสผ่านใหม่ / ปิดการใช้งานบัญชี

> ห้ามใส่ `service_role` หรือ `secret` key ในแอปหรือส่งให้ใคร — ใช้เฉพาะ anon/publishable key
> ความปลอดภัยของข้อมูลบังคับที่ฐานข้อมูลด้วย Row Level Security ไม่ใช่แค่ซ่อนปุ่มในหน้าเว็บ

## อัปเดตเว็บบน Vercel หลังแก้โค้ด
โปรเจกต์ `barcheck` ในบัญชี Vercel `kcinzaa` — ทำใน PowerShell ที่โฟลเดอร์ `app`:
```
npm run build
New-Item -ItemType Directory -Force ..\deploy\barcheck | Out-Null
Copy-Item .\dist\* ..\deploy\barcheck -Recurse -Force
Set-Location ..\deploy\barcheck
npx vercel deploy --prod --yes
```
ค่า `VITE_*` ถูกฝังตอน build (anon key เป็นคีย์สาธารณะ) และ `.env.local` ต้องไม่มี `VITE_DEMO`
ทางเลือก: GitHub Pages อัตโนมัติด้วย `.github/workflows/deploy.yml` (ต้องตั้ง Variables 3 ตัวตามหัวไฟล์)

## สิทธิ์
- **staff**: เบิกของ + เช็คสต็อก ได้ทุกบาร์ เฉพาะ "วันนี้" เพิ่มได้อย่างเดียว แก้/ลบไม่ได้
- **supervisor**: ดูข้อมูลทุกบาร์ ส่งออก Excel พิมพ์เอกสาร (แก้ไม่ได้)
- **admin**: ทุกอย่าง + คลังสินค้า (รับเข้า/ตัดออก/ปรับยอด/ราคา) + จัดการผู้ใช้ + สำรองข้อมูล
