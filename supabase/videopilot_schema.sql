-- VideoPilot AI tables. Run in Garage Operations Supabase SQL Editor.
-- Separate vp_ prefix; user data is isolated by auth.uid().
create table if not exists public.vp_profiles (user_id uuid primary key references auth.users(id) on delete cascade, credits integer not null default 5 check (credits >= 0), plan text not null default 'free', created_at timestamptz not null default now());
create table if not exists public.vp_projects (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, title text not null, product text, brief text, cta text, script text, format text default 'portrait', duration integer default 10, status text not null default 'draft', created_at timestamptz not null default now());
create table if not exists public.vp_brand_kits (user_id uuid primary key references auth.users(id) on delete cascade, business_name text, phone text, website text, brand_color text default '#8b5cf6', updated_at timestamptz not null default now());
create table if not exists public.vp_credit_ledger (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, amount integer not null, reason text not null, reference text, created_at timestamptz not null default now());
alter table public.vp_profiles enable row level security;
alter table public.vp_projects enable row level security;
alter table public.vp_brand_kits enable row level security;
alter table public.vp_credit_ledger enable row level security;
drop policy if exists vp_profiles_select_own on public.vp_profiles;
create policy vp_profiles_select_own on public.vp_profiles for select to authenticated using (user_id = auth.uid());
drop policy if exists vp_profiles_insert_own on public.vp_profiles;
create policy vp_profiles_insert_own on public.vp_profiles for insert to authenticated with check (user_id = auth.uid());
drop policy if exists vp_projects_all_own on public.vp_projects;
create policy vp_projects_all_own on public.vp_projects for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists vp_brand_all_own on public.vp_brand_kits;
create policy vp_brand_all_own on public.vp_brand_kits for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists vp_ledger_select_own on public.vp_credit_ledger;
create policy vp_ledger_select_own on public.vp_credit_ledger for select to authenticated using (user_id = auth.uid());
grant select, insert on public.vp_profiles to authenticated;
grant select, insert, update, delete on public.vp_projects to authenticated;
grant select, insert, update, delete on public.vp_brand_kits to authenticated;
grant select on public.vp_credit_ledger to authenticated;
create or replace function public.vp_handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$ begin
 insert into public.vp_profiles(user_id,credits,plan) values(new.id,5,'free') on conflict(user_id) do nothing;
 insert into public.vp_credit_ledger(user_id,amount,reason) values(new.id,5,'signup_trial');
 return new; end; $$;
drop trigger if exists vp_on_auth_user_created on auth.users;
create trigger vp_on_auth_user_created after insert on auth.users for each row execute procedure public.vp_handle_new_user();
insert into public.vp_profiles(user_id,credits,plan) select id,5,'free' from auth.users on conflict(user_id) do nothing;
