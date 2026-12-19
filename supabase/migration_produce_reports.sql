-- รายงานผลไม้ / น้ำผลไม้ / ผัก / วัตถุดิบสด ของแต่ละเอาท์เล็ต: 1 แถว = 1 บาร์ต่อวัน (ข้อมูลรายการเก็บเป็น jsonb)
-- รันครั้งเดียวใน Supabase SQL Editor (ต้องมีตาราง bars และฟังก์ชัน my_role(), bkk_today() จาก setup.sql แล้ว)
create table if not exists produce_reports (
  id uuid primary key default gen_random_uuid(),
  report_date date not null,
  bar_id text not null references bars(id),
  rows jsonb not null default '{}'::jsonb,
  report_by text not null default '',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (report_date, bar_id)
);
alter table produce_reports enable row level security;

drop policy if exists pr_read on produce_reports;
create policy pr_read on produce_reports for select to authenticated using (true);

-- พนักงาน/แอดมิน บันทึกของวันนี้ได้ · แอดมินย้อนหลังได้ · ผู้ดูแล (supervisor) อ่านอย่างเดียว
drop policy if exists pr_insert on produce_reports;
create policy pr_insert on produce_reports for insert to authenticated
  with check ((my_role() in ('staff','admin') and report_date = bkk_today())
           or (my_role() = 'admin' and report_date <= bkk_today()));
drop policy if exists pr_update on produce_reports;
create policy pr_update on produce_reports for update to authenticated
  using ((my_role() in ('staff','admin') and report_date = bkk_today())
      or (my_role() = 'admin' and report_date <= bkk_today()))
  with check ((my_role() in ('staff','admin') and report_date = bkk_today())
           or (my_role() = 'admin' and report_date <= bkk_today()));
