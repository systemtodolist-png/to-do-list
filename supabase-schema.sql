-- TaskDesk schema. รันไฟล์นี้ใน Supabase SQL Editor เพียงครั้งเดียว
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  username text unique,
  role text not null check (role in ('boss', 'employee')),
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists username text;
create unique index if not exists profiles_username_unique on public.profiles (username) where username is not null;

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  description text,
  assigned_to uuid not null references public.profiles(id),
  due_date date,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  dismissed_at timestamptz
);

alter table public.profiles enable row level security;
alter table public.tasks enable row level security;

create or replace function public.is_boss()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'boss'
  );
$$;

revoke all on function public.is_boss() from public;
grant execute on function public.is_boss() to authenticated;

-- ผู้ใช้เห็นโปรไฟล์ตนเอง; หัวหน้าเห็นรายชื่อทีมทั้งหมด
create policy "profiles_select_self_or_boss"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_boss()));

-- พนักงานเห็นเฉพาะงานเปิดที่มอบหมายให้ตน; หัวหน้าเห็นงานทั้งหมด
create policy "tasks_select_assigned_or_boss"
on public.tasks for select to authenticated
using ((select public.is_boss()) or (assigned_to = (select auth.uid()) and dismissed_at is null));

create policy "tasks_insert_boss_only"
on public.tasks for insert to authenticated
with check ((select public.is_boss()) and created_by = (select auth.uid()));

create policy "tasks_update_boss_only"
on public.tasks for update to authenticated
using ((select public.is_boss()))
with check ((select public.is_boss()));

-- ไม่มี policy ลบงาน: เก็บรายการที่ปิดแล้วเป็นประวัติ

