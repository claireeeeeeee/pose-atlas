create table public.pose_upload_invites (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(btrim(label)) between 1 and 60),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  revoked_at timestamptz,
  uploads integer not null default 0 check (uploads between 0 and 30)
);

alter table public.pose_upload_invites enable row level security;
revoke all on public.pose_upload_invites from public, anon, authenticated;
grant select (id, label, created_at, expires_at, revoked_at, uploads),
      insert (label, token_hash), update (revoked_at)
  on public.pose_upload_invites to authenticated;
grant select, update on public.pose_upload_invites to service_role;
create policy "admins read pose invites" on public.pose_upload_invites
  for select to authenticated using ((select public.is_pose_admin()));
create policy "admins create pose invites" on public.pose_upload_invites
  for insert to authenticated with check ((select public.is_pose_admin()));
create policy "admins revoke pose invites" on public.pose_upload_invites
  for update to authenticated
  using (revoked_at is null and (select public.is_pose_admin()))
  with check (revoked_at is not null and (select public.is_pose_admin()));

alter table public.poses add column upload_invite_id uuid references public.pose_upload_invites(id);
create index poses_upload_invite_id_idx on public.poses(upload_invite_id)
  where upload_invite_id is not null;
grant select, insert on public.poses to service_role;

-- Public image URLs still work, but visitors cannot list bucket contents.
drop policy if exists "pose public images" on storage.objects;
create policy "pose admins list images" on storage.objects
  for select to authenticated
  using (bucket_id = 'pose-images' and (select public.is_pose_admin()));

create function public.save_pose_invite_upload(invite_key uuid, pose_key uuid, pose_title text, object_path text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare invitation public.pose_upload_invites%rowtype;
begin
  select * into invitation from public.pose_upload_invites where id = invite_key for update;
  if not found then
    return 'closed';
  end if;

  if exists (select 1 from public.poses where id = pose_key and upload_invite_id = invite_key) then
    return 'duplicate';
  end if;

  if invitation.revoked_at is not null or invitation.expires_at <= clock_timestamp() or invitation.uploads >= 30 then
    return 'closed';
  end if;

  insert into public.poses (id, title, image_path, published, upload_invite_id)
    values (pose_key, pose_title, object_path, false, invite_key)
    on conflict (id) do nothing;
  if not found then
    return 'conflict';
  end if;

  update public.pose_upload_invites set uploads = uploads + 1 where id = invite_key;
  return 'saved';
end;
$$;

revoke all on function public.save_pose_invite_upload(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.save_pose_invite_upload(uuid, uuid, text, text) to service_role;
