-- เพิ่มที่เก็บลายเซ็น / จำนวนที่รับจริง / หมายเหตุ ตอนเซ็นรับของใน Book (รันครั้งเดียวใน Supabase SQL Editor)
alter table transfer_books add column if not exists signature text;
alter table transfer_books add column if not exists received_lines jsonb;
alter table transfer_books add column if not exists receive_note text;
