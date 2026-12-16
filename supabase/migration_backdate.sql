-- อนุญาตให้ "แอดมิน" บันทึกใบเบิก/ผลเช็คสต็อกย้อนหลังได้ (พนักงานยังบันทึกได้เฉพาะวันนี้)
-- รันครั้งเดียวใน Supabase SQL Editor
drop policy if exists req_insert on requisitions;
create policy req_insert on requisitions for insert to authenticated
  with check (created_by = auth.uid() and (
    (my_role() in ('staff','admin') and req_date = bkk_today())
    or (my_role() = 'admin' and req_date <= bkk_today())));

drop policy if exists bc_insert on barchecks;
create policy bc_insert on barchecks for insert to authenticated
  with check (created_by = auth.uid() and (
    (my_role() in ('staff','admin') and check_date = bkk_today())
    or (my_role() = 'admin' and check_date <= bkk_today())));
