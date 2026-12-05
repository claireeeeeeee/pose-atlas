alter table public.pose_upload_invites
  drop constraint pose_upload_invites_uploads_check,
  add constraint pose_upload_invites_uploads_check check (uploads >= 0);

create or replace function public.save_pose_invite_upload(invite_key uuid, pose_key uuid, pose_title text, object_path text)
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

  if invitation.revoked_at is not null or invitation.expires_at <= clock_timestamp() then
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
