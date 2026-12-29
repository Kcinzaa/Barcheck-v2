-- SOH Control: ยอดคงเหลือทางบัญชีของแต่ละบาร์ ตามรอบรายงาน (1 แถว = 1 บาร์ต่อวันที่)
-- รันครั้งเดียวใน SQL Editor ของฐานข้อมูล — รันซ้ำได้
create table if not exists soh_reports (
  id uuid primary key default gen_random_uuid(),
  bar_id text not null references bars(id),
  report_date date not null,
  rows jsonb not null default '[]'::jsonb,
  imported_by text not null default '',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (bar_id, report_date)
);
alter table soh_reports enable row level security;
-- ราคาทุนอยู่ในรายงานนี้: เฉพาะผู้ดูแลและแอดมินเห็น
drop policy if exists soh_sup on soh_reports;
create policy soh_sup on soh_reports for all to authenticated
  using (my_role() in ('supervisor','admin')) with check (my_role() in ('supervisor','admin'));
grant select, insert, update, delete on soh_reports to authenticated;
