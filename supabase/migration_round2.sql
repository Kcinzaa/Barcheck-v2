-- รอบ 2: ประวัติการแก้ไข — ฐานข้อมูลบันทึกเองว่าใครแก้อะไรเมื่อไหร่
-- รันครั้งเดียวใน Supabase SQL Editor (ต้องมี setup.sql แล้ว) — รันซ้ำได้
create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  user_id uuid,
  tbl text not null,
  row_key text not null,
  action text not null check (action in ('insert','update','delete')),
  bar_id text,
  changes jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_at_idx on audit_log (at desc);
create index if not exists audit_log_row_idx on audit_log (tbl, row_key, at desc);
alter table audit_log enable row level security;
-- อ่านได้เฉพาะผู้ดูแล · ไม่มี policy เขียน/แก้/ลบ จึงทำจากแอปไม่ได้
drop policy if exists al_read on audit_log;
create policy al_read on audit_log for select to authenticated using (my_role() in ('supervisor','admin'));

create or replace function audit_row() returns trigger language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  skip text[] := array['id','created_at','created_by','updated_at','signature','rows'];
  diff jsonb := '{}'::jsonb;
  k text;
  key_ text;
  last_ audit_log%rowtype;
begin
  begin
    -- สต็อกคลังเปลี่ยนจากใบเบิก/รับเข้าอยู่แล้ว ไม่บันทึกซ้ำ
    if tg_table_name = 'items' then skip := skip || 'soh'::text; end if;

    for k in select jsonb_object_keys(o || n) loop
      if not (k = any(skip)) and (o -> k) is distinct from (n -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
      end if;
    end loop;
    -- รายงานเก็บทุกรายการในช่อง rows จึงแยกบันทึกเฉพาะรายการที่เปลี่ยน
    for k in select jsonb_object_keys(coalesce(o -> 'rows', '{}'::jsonb) || coalesce(n -> 'rows', '{}'::jsonb)) loop
      if (o -> 'rows' -> k) is distinct from (n -> 'rows' -> k) then
        diff := diff || jsonb_build_object('rows.' || k, jsonb_build_array(o -> 'rows' -> k, n -> 'rows' -> k));
      end if;
    end loop;

    if diff <> '{}'::jsonb then
      key_ := case tg_table_name
        when 'items' then r ->> 'code'
        when 'profiles' then r ->> 'username'
        when 'requisitions' then concat_ws(' · ', r ->> 'doc_no', r ->> 'item_code')
        when 'barchecks' then concat_ws(' · ', r ->> 'check_date', r ->> 'bar_id', r ->> 'item_code')
        when 'transfer_books' then concat_ws(' · ', r ->> 'ref_no', r ->> 'bar_id')
        else concat_ws(' · ', r ->> 'report_date', r ->> 'bar_id')
      end;

      -- รายงานบันทึกอัตโนมัติทุกวินาที: รวมการแก้ของคนเดิมภายใน 10 นาทีเป็นรายการเดียว (เก็บค่าเดิมสุดไว้)
      if tg_table_name in ('bar_reports','produce_reports') and tg_op = 'UPDATE' then
        select * into last_ from audit_log
          where tbl = tg_table_name and row_key = key_ and user_id is not distinct from auth.uid() and at > now() - interval '10 minutes'
          order by at desc limit 1;
      end if;

      if last_.id is not null then
        for k in select jsonb_object_keys(diff) loop
          if last_.changes ? k then
            diff := jsonb_set(diff, array[k, '0'], coalesce(last_.changes -> k -> 0, 'null'::jsonb));
          end if;
        end loop;
        update audit_log set changes = last_.changes || diff, at = now() where id = last_.id;
      else
        insert into audit_log (user_id, tbl, row_key, action, bar_id, changes)
        values (auth.uid(), tg_table_name, key_, lower(tg_op), r ->> 'bar_id', diff);
      end if;
    end if;
  exception when others then
    -- การเก็บประวัติพลาดต้องไม่ทำให้การบันทึกงานล้ม
    raise warning 'audit_row: %', sqlerrm;
  end;
  return null;
end $$;

do $$
declare t record;
begin
  for t in select * from (values
    ('items', 'insert or update or delete'),
    ('profiles', 'update or delete'),
    ('requisitions', 'update or delete'),
    ('barchecks', 'update or delete'),
    ('transfer_books', 'update or delete'),
    ('bar_reports', 'insert or update or delete'),
    ('produce_reports', 'insert or update or delete')
  ) as v(name, ops) loop
    if to_regclass('public.' || t.name) is not null then
      execute format('drop trigger if exists %I on %I', t.name || '_audit', t.name);
      execute format('create trigger %I after %s on %I for each row execute function audit_row()', t.name || '_audit', t.ops, t.name);
    end if;
  end loop;
end $$;
