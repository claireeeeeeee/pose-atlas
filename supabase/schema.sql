-- Run in Supabase SQL Editor, once per new project.
-- IMPORTANT: register your own email/password user using Supabase Auth UI,
-- then add only your own auth.users UUID to public.admin_users.

create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.poses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) > 0 and char_length(title) <= 100),
  description text not null default '',
  image_path text not null,
  people text not null default '单人',
  scene text not null default '室内',
  mood text not null default '自然感',
  tags text[] not null default '{}',
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists poses_published_created_idx on public.poses(published, created_at desc);
create index if not exists poses_tags_gin_idx on public.poses using gin(tags);

create or replace function public.is_pose_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$select exists (select 1 from public.admin_users where user_id = (select auth.uid()))$$;

create or replace function public.touch_pose_updated_at()
returns trigger language plpgsql set search_path = '' as $$begin new.updated_at = now(); return new; end$$;
drop trigger if exists poses_updated_at on public.poses;
create trigger poses_updated_at before update on public.poses for each row execute function public.touch_pose_updated_at();

alter table public.admin_users enable row level security;
alter table public.poses enable row level security;

-- Anyone can see published poses. Admins can also see drafts.
drop policy if exists "view published or owned admin poses" on public.poses;
create policy "view published or owned admin poses" on public.poses for select to anon, authenticated using (published or (select public.is_pose_admin()));
drop policy if exists "admins create poses" on public.poses;
create policy "admins create poses" on public.poses for insert to authenticated with check ((select public.is_pose_admin()));
drop policy if exists "admins update poses" on public.poses;
create policy "admins update poses" on public.poses for update to authenticated using ((select public.is_pose_admin())) with check ((select public.is_pose_admin()));
drop policy if exists "admins delete poses" on public.poses;
create policy "admins delete poses" on public.poses for delete to authenticated using ((select public.is_pose_admin()));

drop policy if exists "admins view own admin entry" on public.admin_users;
create policy "admins view own admin entry" on public.admin_users for select to authenticated using (user_id = (select auth.uid()));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('pose-images','pose-images',true,20971520,array['image/jpeg','image/png','image/webp','image/gif','image/avif'])
on conflict (id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

-- Read images through public URLs; mutation remains restricted to admin.
drop policy if exists "pose public images" on storage.objects;
create policy "pose public images" on storage.objects for select to public using (bucket_id='pose-images');
drop policy if exists "pose admin upload" on storage.objects;
create policy "pose admin upload" on storage.objects for insert to authenticated with check (bucket_id='pose-images' and (select public.is_pose_admin()));
drop policy if exists "pose admin update" on storage.objects;
create policy "pose admin update" on storage.objects for update to authenticated using (bucket_id='pose-images' and (select public.is_pose_admin())) with check (bucket_id='pose-images' and (select public.is_pose_admin()));
drop policy if exists "pose admin delete" on storage.objects;
create policy "pose admin delete" on storage.objects for delete to authenticated using (bucket_id='pose-images' and (select public.is_pose_admin()));

-- After creating your admin user in Authentication -> Users, run:
-- insert into public.admin_users (user_id) values ('YOUR_AUTH_USER_UUID');
