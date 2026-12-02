-- Handover photo and fuller handover record (polish 6).
--
-- At handover the administrator now adds a photo of the item (or of the handover) and the database keeps it
-- with the handover record: who confirmed it, when, and which photo. The photo lives in a private bucket.
-- Confirming a handover without a photo is refused by the database, not just by the screen.

alter table public.handover_codes
  add column photo_path text,
  add column confirmed_by uuid references public.profiles (id) on delete set null;

alter table public.handover_codes
  add constraint handover_codes_photo_path_check
  check (photo_path is null or (photo_path like claim_id::text || '/%' and char_length(photo_path) <= 200));

create index handover_codes_confirmed_by_idx on public.handover_codes (confirmed_by);

-- ---------- Private bucket for the photos ----------
-- File names follow  <claim id>/<random>.<ext>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('handover-photos', 'handover-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Storage rules run as the person asking, who may not read the handover table, so the checks live in
-- small functions that run with the database's own rights.
create function public.handover_photo_attached(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.handover_codes h where h.photo_path = p_name) $$;

create function public.handover_photo_is_mine(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.handover_codes h
      join public.claims c on c.id = h.claim_id
     where h.photo_path = p_name and c.claimant_id = (select auth.uid())
  )
$$;

create function public.claim_folder_exists(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.claims c where c.id::text = (storage.foldername(p_name))[1]) $$;

revoke all on function public.handover_photo_attached(text) from public, anon;
revoke all on function public.handover_photo_is_mine(text) from public, anon;
revoke all on function public.claim_folder_exists(text) from public, anon;
grant execute on function public.handover_photo_attached(text) to authenticated;
grant execute on function public.handover_photo_is_mine(text) to authenticated;
grant execute on function public.claim_folder_exists(text) to authenticated;

-- Readable by administrators, and by the person who collected the item once the photo is part of their handover.
create policy handover_photos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'handover-photos'
    and ((select public.is_admin()) or public.handover_photo_is_mine(name))
  );

-- Only administrators add photos, and only into the folder of a claim that exists.
create policy handover_photos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'handover-photos'
    and (select public.is_admin())
    and (select public.is_active_user())
    and public.claim_folder_exists(name)
  );

-- A photo that belongs to a handover can never be removed through the API. Leftovers of an upload
-- that was never confirmed can be.
create policy handover_photos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'handover-photos'
    and (select public.is_admin())
    and not public.handover_photo_attached(name)
  );

-- ---------- Look up: more detail for the confirmation summary ----------
create or replace function public.admin_lookup_handover(p_code text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row record;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Only an administrator can look up a handover code.' using errcode = '42501';
  end if;

  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then
    raise exception 'This code is not valid.' using errcode = 'P0002';
  end if;

  select h.claim_id, h.used_at, h.photo_path, c.status, c.claimant_id, c.created_at as claim_created_at,
         r.id as report_id, r.title, r.location,
         p.username, p.user_type, pp.student_id
    into v_row
    from public.handover_codes h
    join public.claims c on c.id = h.claim_id
    join public.reports r on r.id = c.report_id
    join public.profiles p on p.id = c.claimant_id
    join public.profile_private pp on pp.id = c.claimant_id
   where h.code = p_code;

  if not found then
    raise exception 'This code is not valid.' using errcode = 'P0002';
  end if;

  perform public.write_activity_log(v_uid, 'claim', 'handover_code_scanned', 'claim', v_row.claim_id, '{}'::jsonb);

  return jsonb_build_object(
    'claim_id', v_row.claim_id,
    'claim_status', v_row.status,
    'already_used', v_row.used_at is not null,
    'is_own_claim', v_row.claimant_id = v_uid,
    'report_id', v_row.report_id,
    'item_title', v_row.title,
    'item_location', v_row.location,
    'claimant_username', v_row.username,
    'claimant_type', v_row.user_type,
    'claimant_student_id', v_row.student_id,
    'claim_submitted_at', v_row.claim_created_at,
    'confirmed_at', v_row.used_at,
    'photo_path', v_row.photo_path
  );
end;
$$;

-- ---------- Confirm: now needs the photo ----------
drop function public.admin_confirm_handover(text);

create function public.admin_confirm_handover(p_code text, p_photo_path text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_claim uuid;
  v_used timestamptz;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Only an administrator can confirm a handover.' using errcode = '42501';
  end if;

  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then
    raise exception 'This code is not valid.' using errcode = 'P0002';
  end if;

  select h.claim_id, h.used_at into v_claim, v_used from public.handover_codes h where h.code = p_code for update;
  if not found then
    raise exception 'This code is not valid.' using errcode = 'P0002';
  end if;

  if v_used is not null then
    raise exception 'This code has already been used.' using errcode = '23514';
  end if;

  -- The photo must be in this claim's own folder and must really have been uploaded.
  if p_photo_path is null or btrim(p_photo_path) = '' then
    raise exception 'Add a photo of the handover before confirming.' using errcode = '23514';
  end if;
  if p_photo_path not like v_claim::text || '/%' or char_length(p_photo_path) > 200 then
    raise exception 'That photo does not belong to this handover.' using errcode = '23514';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'handover-photos' and o.name = p_photo_path) then
    raise exception 'The photo was not uploaded. Please add it again.' using errcode = '23514';
  end if;

  -- Raises if the claim is not approved or belongs to the person confirming.
  perform public.admin_complete_claim(v_claim);

  update public.handover_codes
     set used_at = now(), photo_path = p_photo_path, confirmed_by = v_uid
   where claim_id = v_claim;

  perform public.write_activity_log(v_uid, 'claim', 'handover_confirmed_by_code', 'claim', v_claim, jsonb_build_object('with_photo', true));
  return v_claim;
end;
$$;

-- ---------- Read the record of a finished handover ----------
create function public.get_handover_record(p_claim_id uuid)
returns table (confirmed_at timestamptz, photo_path text, confirmed_by_name text)
language plpgsql security definer stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_claimant uuid;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Your account cannot do this right now.' using errcode = '42501';
  end if;

  select c.claimant_id into v_claimant from public.claims c where c.id = p_claim_id;
  if not found or (v_claimant <> v_uid and not public.is_admin()) then
    raise exception 'Claim not found.' using errcode = 'P0002';
  end if;

  return query
    select h.used_at, h.photo_path, p.username
      from public.handover_codes h
      left join public.profiles p on p.id = h.confirmed_by
     where h.claim_id = p_claim_id and h.used_at is not null;
end;
$$;

revoke all on function public.admin_lookup_handover(text) from public, anon, authenticated;
revoke all on function public.admin_confirm_handover(text, text) from public, anon, authenticated;
revoke all on function public.get_handover_record(uuid) from public, anon, authenticated;
grant execute on function public.admin_lookup_handover(text) to authenticated;
grant execute on function public.admin_confirm_handover(text, text) to authenticated;
grant execute on function public.get_handover_record(uuid) to authenticated;
