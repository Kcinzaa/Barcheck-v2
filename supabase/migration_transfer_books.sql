-- Book / ใบเบิกรอเซ็นรับ (Booked Transfer): ติดตามใบเบิกจากคลัง KAT Beverage Store ว่าบาร์เซ็นรับแล้วหรือยัง
-- รันครั้งเดียวใน Supabase SQL Editor (ต้องมีตาราง bars และฟังก์ชัน my_role(), bkk_today() จาก setup.sql แล้ว)
create table if not exists transfer_books (
  id uuid primary key default gen_random_uuid(),
  bar_id text not null references bars(id),
  book_date date not null default bkk_today(),
  ref_no text not null,
  source text not null default 'KAT Beverage Store',
  requisition_batch text,
  -- [{ "code": "201105", "name": "...", "qty": 24, "unit": "Btl", "rep": "CHANG Btl." }]  rep = ชื่อรายการใน BAR REPORT ที่ใช้เทียบ Par Stock
  lines jsonb not null default '[]'::jsonb,
  status text not null default 'booked' check (status in ('booked', 'received')),
  received_by text,
  received_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists transfer_books_bar_idx on transfer_books (bar_id, book_date desc);
alter table transfer_books enable row level security;

drop policy if exists tb_read on transfer_books;
create policy tb_read on transfer_books for select to authenticated using (true);

-- พนักงาน/แอดมิน Book ได้ (ของวันนี้) · ผู้ดูแล (supervisor) อ่านอย่างเดียว
drop policy if exists tb_insert on transfer_books;
create policy tb_insert on transfer_books for insert to authenticated
  with check (created_by = auth.uid() and my_role() in ('staff','admin') and status = 'booked' and book_date = bkk_today());

-- เซ็นรับได้ทางเดียว: booked -> received (ห้ามแก้ข้อมูลอื่น/ย้อนกลับ ยกเว้นแอดมิน)
drop policy if exists tb_receive on transfer_books;
create policy tb_receive on transfer_books for update to authenticated
  using (my_role() in ('staff','admin') and status = 'booked')
  with check (status = 'received');

drop policy if exists tb_admin_all on transfer_books;
create policy tb_admin_all on transfer_books for all to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');
