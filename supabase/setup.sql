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
-- seed items: HTML เดิม + ไวน์จาก Excel ทุกเอาต์เล็ต (soh ไวน์=0 รอรับของเข้า)
insert into items (code,grp,name,unit,size,cost,price,soh) values
('201105','BEER','CORONA EXTRA BTL 330ML','Btl',1,52,180,240),
('201106','BEER','HEINEKEN BTL 330ML','Btl',1,48,160,480),
('201109','BEER','CHANG CAN 320ML','Can',1,42,150,480),
('201112','BEER','SINGHA BTL 320ML','Btl',1,45,160,480),
('201088','WINE','SATORI PROSECCO BRUT','25 oz/Btl',25,680,1950,60),
('201089','WINE','GATO NEGRO CABERNET (RED)','25 oz/Btl',25,590,1750,48),
('201097','WINE','GATO NEGRO SAUVIGNON (WHITE)','25 oz/Btl',25,590,1750,48),
('201001','SPIRITS','CAMPARI','25 oz/Btl',25,650,2400,36),
('201009','SPIRITS','JACK DANIEL''S','23 oz/Btl',23,890,3200,48),
('201015','SPIRITS','BEEFEATER LONDON DRY GIN','25 oz/Btl',25,950,3400,42),
('201016','SPIRITS','BOMBAY SAPPHIRE GIN','25 oz/Btl',25,950,3400,40),
('201024','SPIRITS','APEROL APERITIVO','23 oz/Btl',23,720,2600,48),
('201027','SPIRITS','COINTREAU','23 oz/Btl',23,720,2600,32),
('201029','SPIRITS','MALIBU COCONUT','23 oz/Btl',23,720,2600,30),
('201051','SPIRITS','BACARDI CARTA ORO','25 oz/Btl',25,780,2800,48),
('201052','SPIRITS','BACARDI CARTA BLANCA','25 oz/Btl',25,780,2800,60),
('201067','SPIRITS','JW BLACK LABEL','23 oz/Btl',23,1250,4200,48),
('201075','SPIRITS','TEQUILA SIERRA SILVER','23 oz/Btl',23,980,3500,42),
('201079','SPIRITS','SANG SOM SPECIAL RUM','23 oz/Btl',23,320,1200,72),
('201081','SPIRITS','ABSOLUT BLUE VODKA','23 oz/Btl',23,790,2900,64),
('201118','MIXER','COCA-COLA CAN 325ML','Can',1,18,90,600),
('201123','MIXER','PURRA MINERAL WATER','Btl',1,14,75,720),
('201125','MIXER','SINGHA SODA WATER BTL','Btl',1,15,80,600),
('201128','MIXER','SCHWEPPES TONIC CAN','Can',1,18,90,360),
('201138','MIXER','MONIN LYCHEE SYRUP','23 oz/Btl',23,340,1100,24),
('201140','MIXER','MONIN PASSION FRUIT SYRUP','23 oz/Btl',23,340,1100,24),
('10000004','FRESH FRUIT','Banana กล้วยหอม','Each',1,6,25,84),
('10000014','FRESH FRUIT','Coconut มะพร้าว Logo Katathani','Each',1,45,140,100),
('10000102','FRESH FRUIT','Coconut มะพร้าว Logo Vhari','Each',1,45,140,60),
('10000019','FRESH FRUIT','Fresh Passionfruit เสาวรสสด','Kilogram',1,55,180,15),
('10000039','FRESH FRUIT','Mango Ripe มะม่วงสุก โชคอนันต์','Kilogram',1,65,200,20),
('10000046','FRESH FRUIT','Orange Sunquick ส้มซันควิก','Kilogram',1,75,220,20),
('10000052','FRESH FRUIT','Pineapple สับปะรด (ใหญ่)','Kilogram',1,35,120,30),
('10000065','FRESH FRUIT','Watermelon แตงโมกินรี','Kilogram',1,25,110,60),
('10200007','FRESH FRUIT','FS-Marachino Sherry S/W เชอรี่แดงมีก้าน','BTL. 751 GR.',1,185,450,12),
('16800027','JUICE','Fresh Apple Juice Btl น้ำแอปเปิ้ล','BTL. 1 LTR.',33,65,300,30),
('16800100','JUICE','Fresh Blue Lychee juice Nature taste Vhari','GALLON.5 LTR',165,290,1200,10),
('16800030','JUICE','Fresh Guava Juice Btl. น้ำฝรั่ง','BTL. 1 LTR.',33,60,280,24),
('16800031','JUICE','Fresh Lime Juice Btl. น้ำมะนาว','BTL. 1 LTR.',33,85,350,36),
('16800034','JUICE','Fresh Pineapple Juice Btl. น้ำสับปะรดสด','BTL. 1 LTR.',33,62,300,70),
('16800035','JUICE','Fresh Tangerine Juice Btl. น้ำส้มเขียวหวาน','BTL. 1 LTR.',33,68,320,60),
('16800037','JUICE','FS-Juice Coconut น้ำกะทิกล่อง','BOX. 1 KG.',33,72,280,30),
('16800042','JUICE','Tomato Juice Doi Kham น้ำมะเขือเทศดอยคำ','BOX. 200 ML.',1,18,80,60),
('16800046','JUICE','FS-UFC mango Juice น้ำมะม่วง','BTL. 1 LTR.',33,65,300,30),
('16800049','JUICE','Juice Cranberry Ligo น้ำแครนเบอรี่','BTL. 946 ML.',32,85,360,24),
('16800054','JUICE','Pandanus Leaf Juice น้ำใบเตย','GALLON.5 LTR',165,220,950,8),
('16900063','YOGURT & DAIRY','Plain Cup Yoghurt Dutchie โยเกิร์ตถ้วยรสจืด','CUP. 135 GR.',1,16,80,30),
('16900035','YOGURT & DAIRY','Fresh Milk Dutch Mill Gallon นมจืดดัชมิลล์','Liter',33,48,220,40),
('15000060','VEGETABLES & HERBS','Fresh Mint Leave ใบสาระแหน่','Kilogram',1,120,400,5),
('15000069','VEGETABLES & HERBS','Ginger Old ขิงแก่','Kilogram',1,55,180,5),
('15000236','VEGETABLES & HERBS','Lime มะนาวลูก ไร้เมล็ด','Each',1,6,20,600),
('15000080','VEGETABLES & HERBS','Lime มะนาวลูก','Each',1,5,20,600),
('15000151','VEGETABLES & HERBS','Turnip หัวไชเท้า','Kilogram',1,35,120,5),
('18400001','DRIED & PRODUCTION','Agar Agar ผงวุ้น นกเงือก','PACK. 25 GR.',1,18,60,20),
('18400044','DRIED & PRODUCTION','Fried peanuts ถั่วลิสงทอด','Kilogram',1,95,280,12),
('18400055','DRIED & PRODUCTION','Ma Toom มะตูมแห้ง','Kilogram',1,140,420,5),
('19201185','DRIED & PRODUCTION','KAT LEMON DRIED (PA)','Kilogram',1,280,850,5),
('19201186','DRIED & PRODUCTION','KAT ORANGE DRIED (PA)','Kilogram',1,280,850,5),
('19201184','DRIED & PRODUCTION','KAT PINEAPPLE DRIED (PA)','Kilogram',1,260,800,5),
('18900028','DRIED & PRODUCTION','Sugar Brown น้ำตาลแดง','Kilogram',1,38,120,12),
('W9764778','WINE','Castello del Poggio Moscato','Btl',1,1200,2780,0),
('WE415537','WINE','Dr. Loosen "L" Riesling','Btl',1,860,1690,0),
('WDF3FAAE','WINE','Babich, Sauvignon','Btl',1,600,1580,0),
('W378C226','WINE','Hardys Stamp Chardonnay','Btl',1,690,1700,0),
('WDACCF8C','WINE','StoneFish Sauvignon','Btl',1,950,2250,0),
('W9155BA9','WINE','Pio Cesare, Gavi','Btl',1,690,1780,0),
('W50316E2','WINE','Georges Duboeuf Pouilly-Fuisse','Btl',1,0,1990,0),
('WE935978','WINE','F de Fournier, Sancerre','Btl',1,0,1750,0),
('WFCDC7B4','WINE','ROSE','Btl',1,340,1400,0),
('WF47B7FA','WINE','Georges Duboeuf Rose','Btl',1,340,1550,0),
('WB4C19AA','WINE','Babich Pinot Rose','Btl',1,390,1550,0),
('W5FBD3F3','WINE','Fournier Rose','Btl',1,450,1200,0),
('W78BD6A2','WINE','Clay Creek Old Vine Zinfandel','Btl',1,570,1580,0),
('WAD387D4','WINE','Gran Valientte Reserva Carmenere','Btl',1,610,1690,0),
('WFC0898A','WINE','Babich Pinot Noir','Btl',1,750,1750,0),
('W8C50C8A','WINE','Sartori Reius Amarone','Btl',1,530,1590,0),
('WABA5AA5','WINE','Heritages Chateauneuf du Pape','Btl',1,900,2390,0),
('W55F1009','WINE','Brunello di Montalcino','Btl',1,680,2100,0),
('W8FBACE3','WINE','Santori Pinot Grigio','Btl',1,0,1750,0),
('W4B67320','WINE','Montes Sauvignon','Btl',1,4500,12850,0),
('W624CC57','WINE','Doboeuf Reyssie','Btl',1,1200,2780,0),
('WC5733F9','WINE','Fouriner SVG','Btl',1,860,1690,0),
('W79804DA','WINE','Christophe Chablis','Btl',1,950,2250,0),
('W9D00A8B','WINE','Val De Char','Btl',1,690,1780,0),
('W5CC85E7','WINE','Maris Viognier','Btl',1,0,1990,0),
('W26E7C83','WINE','Satori Pinot Grigio','Btl',1,0,1750,0),
('W3B50A43','WINE','L''Altro Char','Btl',1,700,1800,0),
('W09AA46E','WINE','Cascina Chicco','Btl',1,1040,1980,0),
('WF2CD106','WINE','Zeni Soave Clasic DOC','Btl',1,750,1880,0),
('WBC391B0','WINE','Altozano SVG','Btl',1,580,1590,0),
('W540AA29','WINE','Valdebon verdejo','Btl',1,750,1880,0),
('W2CD7A82','WINE','Casillero Sauvignon Blanc','Btl',1,570,1700,0),
('W84CDAD1','WINE','Reservado Char','Btl',1,340,1550,0),
('WD1BDCDC','WINE','Chateau M SVG','Btl',1,570,1580,0),
('W1CBCA0D','WINE','Max''s Chardonnay','Btl',1,750,1750,0),
('W94F5849','WINE','Peter Riesling','Btl',1,760,1890,0),
('W40F1930','WINE','Mad Fish SVG','Btl',1,730,1790,0),
('W6ADF286','WINE','Stonefish SVG','Btl',1,715,2000,0),
('W0A67F1E','WINE','The Riddle Chardonnay','Btl',1,610,1690,0),
('W8964071','WINE','White Haven SVG.','Btl',1,850,2300,0),
('WE3BEFAA','WINE','Kapuka SVG','Btl',1,530,1590,0),
('WDE6396F','WINE','Oyster Bay Char','Btl',1,900,2390,0),
('WC0424AA','WINE','Escarpment Char','Btl',1,790,1790,0),
('WF25F277','WINE','Robert Mondavi SVG','Btl',1,850,1990,0),
('W41344C5','WINE','Rutherford Char','Btl',1,990,2480,0),
('WAF2F100','WINE','Ken Fonester Petit Chenin','Btl',1,680,2100,0),
('W5D7BAFD','WINE','Great Five SVG','Btl',1,380,1590,0),
('WBB9DF92','WINE','Argento Torrontes','Btl',1,590,1650,0),
('WA3624EA','WINE','Familia Char','Btl',1,660,2000,0),
('WF3FBCFF','WINE','Alamos Char','Btl',1,650,1700,0),
('WE0060A5','WINE','Maris Merlot','Btl',1,0,1990,0),
('W3264E21','WINE','Duboeuf Pinot Noir','Btl',1,0,1750,0),
('WAA2055D','WINE','Chateau Moussas,Pauilla','Btl',1,4500,12850,0),
('WAC28A34','WINE','Les Hautss Lynch-MEDOC','Btl',1,1500,2900,0),
('W6AFD686','WINE','Dourthe Margaux','Btl',1,2040,5750,0),
('W15F2E61','WINE','Chateau Bordeaux','Btl',1,670,1700,0),
('W01A033E','WINE','Brunelli Valpolicella','Btl',1,1100,2490,0),
('W25AEFB2','WINE','Casisano Rosso','Btl',1,950,2580,0),
('WEE53CC8','WINE','Sensi Sangiovese Toscana','Btl',1,0,1800,0),
('W238D964','WINE','Crono Chianti','Btl',1,0,3950,0),
('WAE49E8A','WINE','La Vendimia Rioja','Btl',1,790,1950,0),
('WF733ED5','WINE','Cune Crainza','Btl',1,0,2450,0),
('W91B37D8','WINE','Casillero Cab','Btl',1,570,1680,0),
('W5F12DDA','WINE','G7 Gran Carmemere','Btl',1,720,1780,0),
('W556E069','WINE','Memorias Cab','Btl',1,1330,2480,0),
('WA1B5065','WINE','Hugo Merlot','Btl',1,550,1780,0),
('W220F584','WINE','Valient Cab','Btl',1,0,1850,0),
('W4B81927','WINE','Purisima Cab','Btl',1,390,1380,0),
('W38EB843','WINE','Valient Pinot Noir','Btl',1,0,1850,0),
('WC73D101','WINE','Chateau M Grand','Btl',1,0,1800,0),
('W5FAD6A5','WINE','Bin 2 Shiraz','Btl',1,840,1670,0),
('WD81ABE0','WINE','Bin 389 Cab','Btl',1,2850,5440,0),
('WE9443BC','WINE','Chris Ringland Shiraz','Btl',1,760,2750,0),
('WED1F4FA','WINE','Howard Pinot','Btl',1,880,2280,0),
('W0CB90EA','WINE','Stonefish Reserve Shiraz','Btl',1,950,2400,0),
('WD9D4630','WINE','Penfolds Max Shiraz','Btl',1,0,1850,0),
('WCB10319','WINE','Hardy VR Merlot','Btl',1,0,1650,0),
('W2E5B631','WINE','Shell Bay Cab.','Btl',1,490,1680,0),
('W8C599DA','WINE','Penfolds Bin 407 Cab.','Btl',1,0,6000,0),
('W296768E','WINE','White Haven Pinot Noir','Btl',1,950,2300,0),
('WA7E077C','WINE','Babich Merlot','Btl',1,750,1790,0),
('W5BDB031','WINE','Kim Crawford Merlot','Btl',1,830,1850,0),
('WB600305','WINE','Oyster bay Merlot','Btl',1,830,1850,0),
('W2BF3CA0','WINE','Private Bin Pinot Noir','Btl',1,790,1850,0),
('W2E29D5D','WINE','Rutherford Ranch Cab','Btl',1,1500,3490,0),
('W0BA5A11','WINE','Lander Jenkins Cab','Btl',1,890,2400,0),
('WE35B7F3','WINE','Kendall Merlot','Btl',1,1100,2500,0),
('W7A4AC59','WINE','Lander Jenkins Pinot','Btl',1,890,2400,0),
('WD68788D','WINE','Clay Creek Zinfadel','Btl',1,0,2250,0),
('W3A657C8','WINE','Great Five Shiraz','Btl',1,0,1590,0),
('W6D23671','WINE','Great Five Merlot','Btl',1,380,1590,0),
('WDB9DF97','WINE','Kaiken Malbec','Btl',1,380,1590,0),
('WEEA7150','WINE','Luigi Bosca Cab','Btl',1,850,1950,0),
('W5F90DE5','WINE','Luigi Bosca Malbec','Btl',1,890,1890,0),
('WA3FE06C','WINE','Moonlight Rose','Btl',1,830,1680,0),
('WC35BDF2','WINE','Koparepare Rose','Btl',1,520,1480,0),
('W4E4694B','WINE','Duboeuf Syrah Rose (Glass)','Btl',1,650,2200,0),
('W2E33556','WINE','Carmes Chateau','Btl',1,890,2100,0),
('W9ABD2D6','WINE','Moet Brut','Btl',1,0,8600,0),
('W1A3D4FD','WINE','Duval Leroy Brut','Btl',1,0,6800,0),
('W895CDD6','WINE','Gosset Extra Brut','Btl',1,2560,5500,0),
('WCB474A2','WINE','Gosset Grand Rose','Btl',1,3700,7800,0),
('WF2C9606','WINE','Jeanne D''Arc Blanc De Blanc','Btl',1,620,1690,0),
('WCFA5E77','WINE','Hardy Crest Moscato','Btl',1,550,1690,0),
('W8BFEC04','WINE','Piccini Prosecco DOC','Btl',1,690,1880,0),
('WDC6E772','WINE','Jacob Pinot Noir Char','Btl',1,617.41,2000,0),
('W3DC27F0','WINE','Castello Poggio Moscato','Btl',1,1200,2780,0),
('W64819DD','WINE','Carpineto Dogajolo Toscana','Btl',1,860,1690,0),
('W9146CEE','WINE','Pio Cesare L''Altro Gavi','Btl',1,600,1580,0),
('WEED27D1','WINE','Torre Mora Sculunera Etna Bianco','Btl',1,690,1700,0),
('WF45C410','WINE','Schiopetto Collio Friulano','Btl',1,950,2250,0),
('W6F42C4C','WINE','Trimbach Pinot','Btl',1,690,1780,0),
('WC3CEF7C','WINE','Willm Reserve Gewurztraminer','Btl',1,0,1990,0),
('W7E765C3','WINE','Babich Marborough Pinot Noir Rose','Btl',1,340,1550,0),
('W1861525','WINE','Torre Mora Sculunera Etna Rosato','Btl',1,390,1550,0),
('W2961EDA','WINE','Tommasi Poggio','Btl',1,570,1580,0),
('W6D9CAAB','WINE','Fratelli Ponte Barbera D''Asti','Btl',1,610,1690,0),
('W3496965','WINE','Oddero Barbera','Btl',1,750,1750,0),
('W1A11B83','WINE','Reius Sartori','Btl',1,530,1590,0),
('WB254DB8','WINE','Pian Delle Querci Bruenello','Btl',1,900,2390,0),
('W81A63BE','WINE','Paesi Tuoi Vite Colte','Btl',1,680,2100,0),
('WF8313D4','WINE','Pighin Chardonnay','Btl',1,0,1750,0),
('W9F4A5D2','WINE','Planeta La Segreta Bianco','Btl',1,4500,12850,0),
('W397B0DA','WINE','Prego Pecorino','Btl',1,450,1250,0),
('W41AF3CC','WINE','Tarapaca SVG','Btl',1,450,1250,0),
('W67089F7','WINE','Gato negro Char','Btl',1,450,1250,0),
('W461DFDB','WINE','Romeros SVG','Btl',1,450,1250,0),
('W1DA39FB','WINE','Hardy VR Char','Btl',1,450,1250,0),
('W26C1FBD','WINE','Wolf Blass Char','Btl',1,420,1250,0),
('WF67BAED','WINE','Sacred Hill Char','Btl',1,430,1250,0),
('W2291912','WINE','Sediba Chenin','Btl',1,420,1250,0),
('W8BCD5D4','WINE','Golden Paws Char','Btl',1,420,1250,0),
('WBBE4612','WINE','Mountain Chenin','Btl',1,430,1250,0),
('W9FEAA3D','WINE','Placido Moscato','Btl',1,450,1250,0),
('WBA924F1','WINE','Tarapaca Cab','Btl',1,450,1250,0),
('WA2A803E','WINE','Alto Romeros Merlot','Btl',1,450,1250,0),
('W21E52B5','WINE','Alto Romeros Cab','Btl',1,450,1250,0),
('W7FA5A9D','WINE','Hardy VR Cab','Btl',1,420,1250,0),
('WF86EFF0','WINE','Hardy VR Shiraz','Btl',1,420,1250,0),
('WD2CE9F4','WINE','Moutain Shiraz','Btl',1,420,1250,0),
('W77BAA7B','WINE','Wolf Blass Cab','Btl',1,430,1250,0),
('WC648920','WINE','Two Oceans Shiraz','Btl',1,430,1250,0),
('W7BAADDB','WINE','ROSE WINE','Btl',1,0,1250,0),
('WF3AA08F','WINE','Gato Rose','Btl',1,0,1250,0),
('W0B612B7','WINE','Moet & Chondon L.','Btl',1,3182.86,6800,0),
('WB551C2C','WINE','Piper Heisieck Cuvee','Btl',1,2900,5600,0),
('W530FD06','WINE','Piper Heisieck Essentiel','Btl',1,2900,5600,0),
('W28F7B91','WINE','Mum Cordon Rouge','Btl',1,2202.95,3700,0),
('W0B25BAE','WINE','Blanc De Blancs Brut','Btl',1,550,1290,0),
('WD9B3270','WINE','Shell Bay Char','Btl',1,490,1400,0),
('WE409E68','WINE','Shell Bay Shiraz','Btl',1,490,1400,0),
('W15DD9D3','WINE','Gato Reserve SVG','Btl',1,490,1400,0),
('WEABBD76','WINE','Gato Reserve Cab','Btl',1,490,1400,0),
('W30337CD','WINE','Legende Bordeaux','Btl',1,1200,2780,0),
('WA4876AF','WINE','Malacce Montecucco','Btl',1,860,1690,0),
('WF05046F','WINE','La Piuma Orvieto Classic','Btl',1,600,1580,0),
('W02295E5','WINE','Umani Ronchi Casal Di Serra','Btl',1,690,1700,0),
('WFAACF0C','WINE','Donnafugata Anthilia Sicilia','Btl',1,950,2250,0),
('WAF3EAAB','WINE','Sileni C/S Svg.','Btl',1,690,1780,0),
('W36141D2','WINE','Peter Zummer Schiava','Btl',1,0,1990,0),
('W8E2B364','WINE','Frescobaldi Alie','Btl',1,700,1800,0),
('WE87B190','WINE','Los Vascos','Btl',1,700,1800,0),
('W635CBFC','WINE','Gerard Bertrand Gris','Btl',1,1040,1980,0),
('WDD83980','WINE','Champage & Sparkling','Btl',1,580,1590,0),
('WFC7F80B','WINE','Prosecco Spumante Brut','Btl',1,750,1880,0),
('W1D78E39','WINE','Villa Sandi Prosecce Rose','Btl',1,570,1700,0),
('W4D058DC','WINE','Cremant D''Alsace Brut','Btl',1,340,1400,0),
('W0C8900B','WINE','Nicolas Feuillatte Brut','Btl',1,340,1400,0),
('W07D4B2A','WINE','RED WINE','Btl',1,390,1550,0),
('W060BE94','WINE','Portillo Organic Malbec','Btl',1,450,1200,0),
('W5BADD44','WINE','Anakena Nuna Carmenera','Btl',1,570,1580,0),
('WB33BFEA','WINE','Lucien Albrecht Pinot Noir','Btl',1,750,1750,0),
('W80EBDCD','WINE','Hussmann Baron','Btl',1,760,1890,0),
('W68BD416','WINE','Gerard Bertrand Cab','Btl',1,730,1790,0),
('W4DD3771','WINE','Enzo Bartoli Barbaresco','Btl',1,490,1680,0),
('WD310650','WINE','Frescobaldi Nipozzano','Btl',1,715,2000,0)
on conflict (code) do nothing;
