-- รอบ 3: จับคู่บาร์โค้ดบนขวด/แพ็กเกจกับสินค้าในคลัง (สแกนตอนนับสต็อก)
-- รันครั้งเดียวใน Supabase SQL Editor (ต้องมี setup.sql แล้ว) — รันซ้ำได้
create table if not exists item_barcodes (
  barcode text primary key,
  item_code text not null references items(code) on delete cascade,
  created_by uuid not null default auth.uid() references profiles(id),
  created_at timestamptz not null default now()
);
alter table item_barcodes enable row level security;

drop policy if exists ib_read on item_barcodes;
create policy ib_read on item_barcodes for select to authenticated using (my_role() in ('staff','supervisor','admin'));

-- พนักงานจับคู่บาร์โค้ดใหม่ได้ · แก้/ลบการจับคู่ได้เฉพาะแอดมิน
drop policy if exists ib_insert on item_barcodes;
create policy ib_insert on item_barcodes for insert to authenticated
  with check (created_by = auth.uid() and my_role() in ('staff','admin'));
drop policy if exists ib_admin on item_barcodes;
create policy ib_admin on item_barcodes for all to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');
