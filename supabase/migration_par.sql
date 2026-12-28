-- Par ที่แอดมินแก้ได้จากในแอป (หน้า "ตั้งค่า Par")
-- รันครั้งเดียวใน Supabase SQL Editor (ต้องมี setup.sql และ migration_round2.sql แล้ว) — รันซ้ำได้
create table if not exists par_settings (
  id uuid primary key default gen_random_uuid(),
  bar_id text not null references bars(id),
  kind text not null check (kind in ('produce','report')),
  item_key text not null,       -- ผลไม้/วัตถุดิบ = รหัสสินค้า · เครื่องดื่ม = ชื่อรายการใน BAR REPORT
  max numeric check (max >= 0), -- ผลไม้/วัตถุดิบใช้ช่องนี้เป็น Par · ว่างทั้งคู่ = ไม่กำหนด Par
  min numeric check (min >= 0),
  unique (bar_id, kind, item_key)
);
alter table par_settings enable row level security;
drop policy if exists ps_read on par_settings;
create policy ps_read on par_settings for select to authenticated using (my_role() in ('staff','supervisor','admin'));
drop policy if exists ps_admin on par_settings;
create policy ps_admin on par_settings for all to authenticated using (my_role() = 'admin') with check (my_role() = 'admin');

-- เก็บประวัติการแก้ Par
create or replace function audit_par() returns trigger language plpgsql security definer set search_path = public as $$
declare
  r par_settings%rowtype;
  diff jsonb := '{}'::jsonb;
  old_max numeric; old_min numeric; new_max numeric; new_min numeric;
begin
  begin
    if tg_op = 'DELETE' then r := old; else r := new; end if;
    if tg_op <> 'INSERT' then old_max := old.max; old_min := old.min; end if;
    if tg_op <> 'DELETE' then new_max := new.max; new_min := new.min; end if;
    if old_max is distinct from new_max then diff := diff || jsonb_build_object('max', jsonb_build_array(old_max, new_max)); end if;
    if old_min is distinct from new_min then diff := diff || jsonb_build_object('min', jsonb_build_array(old_min, new_min)); end if;
    insert into audit_log (user_id, tbl, row_key, action, bar_id, changes)
    values (auth.uid(), 'par_settings', concat_ws(' · ', r.bar_id, r.item_key), lower(tg_op), r.bar_id, diff);
  exception when others then
    raise warning 'audit_par: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists par_settings_audit on par_settings;
create trigger par_settings_audit after insert or update or delete on par_settings for each row execute function audit_par();
