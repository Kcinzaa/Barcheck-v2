-- แจ้งด่วนเข้า LINE + สำรองข้อมูลอัตโนมัติ
-- รันใน Supabase SQL Editor หลังจาก (1) ตั้งเวลาสรุปประจำวันใน migration_line.sql สำเร็จแล้ว และ (2) Deploy โค้ด line-alerts ตัวใหม่แล้ว
-- ไม่ต้องกรอก CRON_KEY ซ้ำ: คัดลอกคำสั่งจากงาน barcheck-line-daily ที่ตั้งไว้แล้ว — รันซ้ำได้

-- กันแจ้งซ้ำ: จำว่าเรื่องไหนแจ้งไปแล้ว
create table if not exists line_alerted (
  key text primary key,
  created_at timestamptz not null default now()
);
alter table line_alerted enable row level security;
-- ของที่หมดอยู่แล้วตอนนี้ ถือว่าแจ้งแล้ว (จะแจ้งเฉพาะรายการที่หมดใหม่)
insert into line_alerted (key) select 'out:' || code from items where active and soh <= 0 on conflict do nothing;

-- ที่เก็บไฟล์สำรอง (ส่วนตัว อ่านได้เฉพาะแอดมิน)
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;
drop policy if exists backups_admin_read on storage.objects;
create policy backups_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'backups' and public.my_role() = 'admin');

-- แจ้งด่วน: ทุกชั่วโมง 08:00–20:00 น. (pg_cron ใช้เวลา UTC)
select cron.schedule('barcheck-line-urgent', '0 1-13 * * *', replace(command, $q$'{}'::jsonb$q$, $q$'{"type":"urgent"}'::jsonb$q$))
from cron.job where jobname = 'barcheck-line-daily';
-- สำรองข้อมูล: ทุกคืน 02:00 น.
select cron.schedule('barcheck-backup', '0 19 * * *', replace(command, $q$'{}'::jsonb$q$, $q$'{"type":"backup"}'::jsonb, timeout_milliseconds := 60000$q$))
from cron.job where jobname = 'barcheck-line-daily';

-- ต้องเห็น 3 แถว (daily, urgent, backup) และ active = true
select jobname, schedule, active from cron.job where jobname like 'barcheck-%' order by jobname;
