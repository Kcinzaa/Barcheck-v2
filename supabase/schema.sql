-- =====================================================================
-- BarCheck schema for Supabase  (run once in SQL Editor, then seed.sql)
-- Roles: staff (บาร์: เขียนอย่างเดียว) | supervisor (ดูข้อมูล) | admin (จัดการทั้งหมด)
-- =====================================================================
create type app_role as enum ('staff', 'supervisor', 'admin');

create table bars (
  id text primary key, code text not null, name text not null, sort int not null default 0
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  full_name text not null default '',
  role app_role not null default 'staff',
  bar_id text references bars(id),          -- บาร์ที่ประจำ (null = เลือกได้ทุกบาร์)
  active boolean not null default true
);

create table items (
  code text primary key,
  grp text not null,
  name text not null,
  unit text not null default 'Each',
  size numeric not null default 1,           -- oz ต่อหน่วย (>1 = สินค้าตวง)
  cost numeric not null default 0,
  price numeric not null default 0,
  soh numeric not null default 0,            -- สต็อกคลังกลาง
  active boolean not null default true
);

-- ใบเบิก: 1 แถว = 1 รายการที่เบิก (หน่วยสินค้า) / เขียนได้อย่างเดียว
create table requisitions (
  id uuid primary key default gen_random_uuid(),
  req_date date not null,
  bar_id text not null references bars(id),
  item_code text not null references items(code),
  qty numeric not null check (qty > 0),
  batch_id uuid not null,                    -- 1 ใบเบิก = หลายแถวที่ batch_id เดียวกัน
  doc_no text not null,
  approver text not null default '',
  issuer text not null default '',
  created_by uuid not null default auth.uid() references profiles(id),
  created_at timestamptz not null default now()
);
create index on requisitions (req_date, bar_id);

-- ความเคลื่อนไหวสต็อกคลังกลาง: รับเข้า / ตัดออก / ปรับยอด (qty = ส่วนต่างแบบมีเครื่องหมาย)
create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  item_code text not null references items(code),
  kind text not null check (kind in ('receive','writeoff','adjust')),
  qty numeric not null check (qty <> 0),
  note text not null default '',
  created_by uuid not null default auth.uid() references profiles(id),
  created_at timestamptz not null default now()
);
create index on stock_movements (item_code, created_at desc);

-- เช็คสต็อก: ทุกจำนวนเป็นหน่วยย่อย (oz ถ้า size>1 ไม่งั้นเป็นหน่วยนับ)
create table barchecks (
  id uuid primary key default gen_random_uuid(),
  check_date date not null,
  bar_id text not null references bars(id),
  item_code text not null references items(code),
  open_qty numeric not null default 0,
  req_qty numeric not null default 0,
  spoil_qty numeric not null default 0,
  sale_qty numeric not null default 0,
  phys_qty numeric,                           -- null = ไม่ได้นับ
  close_qty numeric not null,                 -- ยอดปิดจริง (นับจริง หรือคำนวณ)
  created_by uuid not null default auth.uid() references profiles(id),
  created_at timestamptz not null default now(),
  unique (check_date, bar_id, item_code)
);

-- ---------- helpers ----------
create function my_role() returns app_role language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active $$;

create function my_bar() returns text language sql stable security definer set search_path = public as
$$ select bar_id from profiles where id = auth.uid() $$;

create function bkk_today() returns date language sql stable as
$$ select (now() at time zone 'Asia/Bangkok')::date $$;

-- สร้าง profile อัตโนมัติเมื่อมี user ใหม่ (ต้องปิด public signup ใน Dashboard ด้วย)
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, username, full_name)
  values (new.id, split_part(new.email, '@', 1), split_part(new.email, '@', 1));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ตัด/คืนสต็อกคลังกลางอัตโนมัติ
create function req_stock_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update items set soh = soh - new.qty where code = new.item_code and soh >= new.qty;
    if not found then raise exception 'สต็อกคลังกลางไม่พอ: %', new.item_code; end if;
    return new;
  else
    update items set soh = soh + old.qty where code = old.item_code;
    return old;
  end if;
end $$;
create trigger requisitions_stock after insert or delete on requisitions
  for each row execute function req_stock_sync();

create function movement_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update items set soh = soh + new.qty where code = new.item_code and soh + new.qty >= 0;
  if not found then raise exception 'สต็อกไม่พอสำหรับตัดออก: %', new.item_code; end if;
  return new;
end $$;
create trigger movements_stock after insert on stock_movements
  for each row execute function movement_sync();

-- ---------- Row Level Security ----------
alter table stock_movements enable row level security;
alter table bars enable row level security;
alter table profiles enable row level security;
alter table items enable row level security;
alter table requisitions enable row level security;
alter table barchecks enable row level security;

create policy bars_read on bars for select to authenticated using (true);

create policy profiles_read on profiles for select to authenticated
  using (id = auth.uid() or my_role() in ('supervisor','admin'));
create policy profiles_admin_update on profiles for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

create policy items_read on items for select to authenticated using (true);
create policy items_admin_write on items for all to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

-- STAFF: ทำงานได้ทุกบาร์ แต่ insert อย่างเดียว เฉพาะ "วันนี้" (ไม่มี update/delete)
create policy req_insert on requisitions for insert to authenticated
  with check (my_role() in ('staff','admin') and req_date = bkk_today() and created_by = auth.uid());
create policy req_read on requisitions for select to authenticated
  using (my_role() in ('staff','supervisor','admin'));
create policy req_admin_update on requisitions for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');
create policy req_admin_delete on requisitions for delete to authenticated using (my_role() = 'admin');

create policy bc_insert on barchecks for insert to authenticated
  with check (my_role() in ('staff','admin') and check_date = bkk_today() and created_by = auth.uid());
create policy bc_read on barchecks for select to authenticated
  using (my_role() in ('staff','supervisor','admin'));

-- stock_movements: ผู้ดูแลอ่านได้, เขียนได้เฉพาะ admin, แก้/ลบไม่ได้
create policy mv_read on stock_movements for select to authenticated using (my_role() in ('supervisor','admin'));
create policy mv_admin_insert on stock_movements for insert to authenticated
  with check (my_role() = 'admin' and created_by = auth.uid());
create policy bc_admin_update on barchecks for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');
create policy bc_admin_delete on barchecks for delete to authenticated using (my_role() = 'admin');

-- ---------- ข้อมูลบาร์ ----------
insert into bars (id, code, name, sort) values
 ('coconut-bar','BAR-01','Coconut Bar',1),('mango-bar','BAR-02','Mango Bar',2),
 ('pineapple-bar','BAR-03','Pineapple Bar',3),('beach-club-bar','BAR-04','Beach Club Bar',4),
 ('palm-bar','BAR-05','Palm Bar',5),('fisherman-terrace','BAR-06','Fisherman Terrace',6),
 ('chomtalay-bar','BAR-07','Chomtalay Bar',7),('ray-bar','BAR-08','Ray Bar',8),
 ('tree-house','BAR-09','Tree House',9),('the-cove','BAR-10','The Cove',10),
 ('pippin','BAR-11','Pippin',11),('farm-and-frame','BAR-12','Farm & Frame',12);
