-- Phase 8, part 1: approved campus locations and QR handover codes.

-- ---------- Campus locations ----------
-- A controlled list, so reports use the same names and can be searched reliably.
-- The starter list is generic: replace it with the real Capitol University building names.
create table public.campus_locations (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  area text not null check (char_length(btrim(area)) between 2 and 40),
  sort_order integer not null default 100,
  is_active boolean not null default true
);

alter table public.campus_locations enable row level security;
revoke all on public.campus_locations from anon, authenticated;
grant select on public.campus_locations to authenticated;

create policy campus_locations_select on public.campus_locations
  for select to authenticated using (is_active);

insert into public.campus_locations (slug, name, area, sort_order) values
  ('main-gate', 'Main gate and guardhouse', 'Entrances', 10),
  ('administration', 'Administration building', 'Offices', 20),
  ('registrar', 'Registrar and cashier', 'Offices', 30),
  ('library', 'Library', 'Study areas', 40),
  ('classrooms', 'Classroom buildings', 'Classes', 50),
  ('science-labs', 'Science laboratories', 'Classes', 60),
  ('computer-labs', 'Computer laboratories', 'Classes', 70),
  ('cafeteria', 'Cafeteria', 'Food and rest', 80),
  ('gymnasium', 'Gymnasium', 'Sports', 90),
  ('oval', 'Oval and open grounds', 'Sports', 100),
  ('chapel', 'Chapel', 'Other', 110),
  ('restrooms', 'Restrooms', 'Other', 120),
  ('parking', 'Parking area', 'Entrances', 130);

alter table public.reports
  add column campus_location text references public.campus_locations (slug) on update cascade on delete set null;

grant update (campus_location) on public.reports to authenticated;
-- insert is already granted on the whole table.

-- ---------- Handover codes ----------
-- One random code per approved claim. The code is the only thing in the QR image:
-- no names, student numbers or emails. Nobody can read this table directly.
create table public.handover_codes (
  claim_id uuid primary key references public.claims (id) on delete cascade,
  code text not null unique check (code ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  used_at timestamptz
);

alter table public.handover_codes enable row level security;
revoke all on public.handover_codes from anon, authenticated;

-- The claimant asks for the code of their own approved claim (made on first request).
create function public.get_my_handover_code(p_claim_id uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_claim public.claims%rowtype;
  v_code text;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Your account cannot do this right now.' using errcode = '42501';
  end if;

  select * into v_claim from public.claims c where c.id = p_claim_id;
  if not found or v_claim.claimant_id <> v_uid then
    raise exception 'Claim not found.' using errcode = 'P0002';
  end if;

  if v_claim.status <> 'approved' then
    raise exception 'A handover code is only available for an approved claim.' using errcode = '23514';
  end if;

  select h.code into v_code from public.handover_codes h where h.claim_id = p_claim_id;
  if v_code is null then
    v_code := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.handover_codes (claim_id, code) values (p_claim_id, v_code);
  end if;

  return v_code;
end;
$$;

-- Staff look up what a scanned code belongs to. Only what is needed to check the person in front of them.
create function public.admin_lookup_handover(p_code text)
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

  select h.claim_id, h.used_at, c.status, c.claimant_id, r.id as report_id, r.title, r.location,
         p.username, p.user_type
    into v_row
    from public.handover_codes h
    join public.claims c on c.id = h.claim_id
    join public.reports r on r.id = c.report_id
    join public.profiles p on p.id = c.claimant_id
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
    'claimant_type', v_row.user_type
  );
end;
$$;

-- Staff confirm the handover after checking the person. Uses the normal completion rules.
create function public.admin_confirm_handover(p_code text)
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

  -- Raises if the claim is not approved or belongs to the person confirming.
  perform public.admin_complete_claim(v_claim);

  update public.handover_codes set used_at = now() where claim_id = v_claim;

  perform public.write_activity_log(v_uid, 'claim', 'handover_confirmed_by_code', 'claim', v_claim, '{}'::jsonb);
  return v_claim;
end;
$$;

revoke all on function public.get_my_handover_code(uuid) from public, anon, authenticated;
revoke all on function public.admin_lookup_handover(text) from public, anon, authenticated;
revoke all on function public.admin_confirm_handover(text) from public, anon, authenticated;
grant execute on function public.get_my_handover_code(uuid) to authenticated;
grant execute on function public.admin_lookup_handover(text) to authenticated;
grant execute on function public.admin_confirm_handover(text) to authenticated;
