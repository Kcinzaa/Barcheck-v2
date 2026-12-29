-- สิ่งที่ Supabase มีให้อยู่แล้ว แต่ Neon ไม่มี: role, auth.users, auth.uid() — ทำให้ SQL เดิมใช้ได้ต่อ
create extension if not exists pgcrypto;

do $$ begin
  create role authenticated nologin;
exception when duplicate_object then null; end $$;
do $$ begin
  execute format('grant authenticated to %I', current_user);
exception when others then raise notice 'grant authenticated: %', sqlerrm; end $$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  encrypted_password text not null default '',
  created_at timestamptz not null default now()
);
-- เซิร์ฟเวอร์ตั้งค่า app.uid ต่อคำขอ ก่อนสลับเป็น role authenticated
create or replace function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('app.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

-- เซสชันและไฟล์สำรอง อยู่นอก public: role authenticated เข้าไม่ถึง
create table if not exists auth.sessions (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists auth.login_attempts (
  email text primary key,
  failed integer not null default 0,
  locked_until timestamptz
);
create table if not exists auth.backups (
  name text primary key,
  content text not null,
  created_at timestamptz not null default now()
);
