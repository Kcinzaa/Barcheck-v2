-- ตารางที่ Supabase สร้างจาก migration_line / migration_auto (ส่วนที่ไม่ใช้ pg_cron)
create table if not exists line_targets (
  group_id text primary key,
  created_at timestamptz not null default now()
);
alter table line_targets enable row level security;
create table if not exists line_alerted (
  key text primary key,
  created_at timestamptz not null default now()
);
alter table line_alerted enable row level security;

-- สิทธิ์ระดับตาราง (เหมือนค่าเริ่มต้นของ Supabase) — สิทธิ์ระดับแถวคุมด้วย policy เดิม
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
