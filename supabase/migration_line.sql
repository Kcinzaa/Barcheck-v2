-- สรุปประจำวันเข้า LINE — รันใน Supabase SQL Editor หลัง Deploy ฟังก์ชัน line-alerts แล้ว
-- ก่อนกด Run แก้ 2 จุดในคำสั่งตั้งเวลาด้านล่าง: ที่อยู่ฟังก์ชัน และ CRON_KEY (ค่าเดียวกับใน Edge Functions → Secrets)
create table if not exists line_targets (
  group_id text primary key,
  created_at timestamptz not null default now()
);
-- ไม่มี policy: ผู้ใช้แอปอ่าน/เขียนไม่ได้ มีแต่ฟังก์ชันฝั่งเซิร์ฟเวอร์
alter table line_targets enable row level security;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- '0 13 * * *' = 20:00 น. ตามเวลาไทย (pg_cron ใช้เวลา UTC) — อยากได้ 18:00 น. เปลี่ยนเป็น '0 11 * * *'
select cron.schedule('barcheck-line-daily', '0 13 * * *', $$
  select net.http_post(
    url := 'https://YOUR-PROJECT.supabase.co/functions/v1/line-alerts',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', 'PUT-YOUR-CRON-KEY-HERE'),
    body := '{}'::jsonb
  );
$$);

-- ทดสอบส่งทันที: คัดเฉพาะคำสั่ง select net.http_post(...) ด้านบน (ตั้งแต่ select ถึง );) แล้วกด Run
