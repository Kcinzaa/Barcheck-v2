-- รอบ 1: ลายเซ็นผู้อนุมัติใบเบิก + เหตุผลของเสียในเช็คสต็อก
-- รันครั้งเดียวใน Supabase SQL Editor (ต้องมี setup.sql แล้ว) — รันซ้ำได้
alter table barchecks add column if not exists spoil_reason text;

create table if not exists requisition_signatures (
  batch_id uuid primary key,
  req_date date not null,
  bar_id text not null references bars(id),
  signature text not null,
  created_by uuid not null default auth.uid() references profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists requisition_signatures_day_idx on requisition_signatures (req_date, bar_id);
alter table requisition_signatures enable row level security;

drop policy if exists rs_read on requisition_signatures;
create policy rs_read on requisition_signatures for select to authenticated using (my_role() in ('staff','supervisor','admin'));

-- เซ็นได้พร้อมตอนส่งใบเบิกเท่านั้น แก้/ลบไม่ได้
drop policy if exists rs_insert on requisition_signatures;
create policy rs_insert on requisition_signatures for insert to authenticated
  with check (created_by = auth.uid() and my_role() in ('staff','admin') and (req_date = bkk_today() or my_role() = 'admin'));
