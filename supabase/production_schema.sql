-- CUAgain: complete database setup for a NEW, EMPTY Supabase project.
-- Built from supabase/migrations by scripts/build-schema.sh. Run it once, in the SQL editor.
-- Do NOT run it on a project that already has these tables.

-- =====================================================================
-- 20261127000001_types_and_settings.sql
-- =====================================================================
-- CUAgain Phase 3, migration 1 of 7: shared types, settings and helper triggers.
--
-- How access control works in this project (read this once, it applies to every file):
--   1. Every table has Row Level Security (RLS) switched on. With no policy, nobody can touch a row.
--   2. Supabase gives the API roles (anon, authenticated) full access to every new table by default,
--      so each table below first REVOKES everything and then GRANTS only what the app needs.
--   3. Anything a normal user must not do directly (change their role, approve a claim, create a
--      notification) has no grant at all. It happens only inside a SECURITY DEFINER function that
--      checks who is calling.

-- ---------- Types ----------

create type public.app_role as enum ('student', 'staff', 'teacher', 'admin', 'super_admin');
create type public.user_type as enum ('student', 'staff', 'teacher');
create type public.account_status as enum ('active', 'suspended');
create type public.report_type as enum ('lost', 'found');
create type public.report_status as enum ('open', 'under_review', 'claimed', 'completed');
create type public.claim_status as enum (
  'pending', 'under_review', 'more_info_required', 'approved', 'rejected', 'completed', 'cancelled'
);
create type public.message_request_status as enum ('pending', 'accepted', 'declined');
create type public.log_category as enum ('user', 'report', 'claim', 'communication', 'administrator', 'security', 'system');
create type public.error_severity as enum ('info', 'warning', 'error', 'critical');
create type public.error_resolution as enum ('open', 'investigating', 'resolved', 'ignored');

-- ---------- Shared trigger: keep updated_at honest ----------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

-- ---------- Settings ----------
-- A tiny key/value table for rules that must be changeable without redeploying the app.
-- Only super admins can read or change it. Database triggers read it internally.

create table public.app_settings (
  key text primary key,
  value text,
  description text,
  updated_at timestamptz not null default now()
);

create trigger app_settings_set_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

insert into public.app_settings (key, value, description) values
  (
    'allowed_email_domain',
    null,
    'Approved school email domain, for example g.cu.edu.ph (no @). While empty, any domain is accepted at registration. Set it once the university confirms the exact domain.'
  );

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;
grant update (value) on public.app_settings to authenticated;
-- Policies are added in migration 2, after the role helper functions exist.

-- =====================================================================
-- 20261127000002_profiles_and_roles.sql
-- =====================================================================
-- CUAgain Phase 3, migration 2 of 7: profiles, roles, avatars and the registration trigger.
--
-- Why two profile tables?
--   RLS decides which ROWS a user can see, never which columns. The roadmap wants username, avatar
--   and user type to be visible to other users, but student ID and school email to stay private.
--   So public fields live in `profiles` (any signed-in user can read) and private fields live in
--   `profile_private` (only the owner and administrators can read).
--
-- Roles live in `profile_private.role`. No API role can write that column. The only ways to change
-- it are set_user_role() below (super admins only) or the SQL editor.

-- ---------- Avatars ----------

create table public.avatars (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9-]{1,40}$'),
  label text not null check (char_length(label) between 1 and 60),
  image_path text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Profiles (public) ----------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_.]{3,20}$'),
  user_type public.user_type not null,
  avatar_id uuid references public.avatars (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Usernames are unique regardless of capitalisation: "Fritz" and "fritz" are the same name.
create unique index profiles_username_lower_key on public.profiles (lower(username));

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------- Profiles (private) ----------

create table public.profile_private (
  id uuid primary key references public.profiles (id) on delete cascade,
  student_id text not null unique check (student_id ~ '^[0-9]{7}$'),
  email text not null,
  role public.app_role not null default 'student',
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profile_private_role_idx on public.profile_private (role);

create trigger profile_private_set_updated_at
  before update on public.profile_private
  for each row execute function public.set_updated_at();

-- ---------- Role helpers ----------
-- SECURITY DEFINER so they can read profile_private from inside RLS policies without causing
-- a policy to call itself. search_path is pinned so nobody can hijack them with a look-alike table.

create function public.current_user_role()
returns public.app_role
language sql stable security definer
set search_path = ''
as $$
  select p.role from public.profile_private p where p.id = (select auth.uid())
$$;

create function public.is_active_user()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select p.status = 'active' from public.profile_private p where p.id = (select auth.uid())),
    false
  )
$$;

create function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role in ('admin', 'super_admin') and p.status = 'active'
       from public.profile_private p where p.id = (select auth.uid())),
    false
  )
$$;

create function public.is_super_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role = 'super_admin' and p.status = 'active'
       from public.profile_private p where p.id = (select auth.uid())),
    false
  )
$$;

revoke all on function public.current_user_role() from public, anon, authenticated;
revoke all on function public.is_active_user() from public, anon, authenticated;
revoke all on function public.is_admin() from public, anon, authenticated;
revoke all on function public.is_super_admin() from public, anon, authenticated;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_super_admin() to authenticated;

-- ---------- Activity log writer ----------
-- The activity_logs table is created in migration 6. This function is only called from other
-- SECURITY DEFINER functions, so it is not exposed to the API at all.

create function public.write_activity_log(
  p_actor uuid,
  p_category public.log_category,
  p_action text,
  p_target_type text default null,
  p_target_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.activity_logs (actor_id, category, action, target_type, target_id, metadata)
  values (p_actor, p_category, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke all on function public.write_activity_log(uuid, public.log_category, text, text, uuid, jsonb)
  from public, anon, authenticated;

-- ---------- Registration rules, enforced by the database ----------
-- The browser also checks these, but anyone can skip the browser and call the Auth API directly.
-- So the real rules live here. If any rule fails, the whole sign-up is rolled back.

create function public.assert_valid_school_email(p_email text, p_student_id text)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_domain text;
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
    raise exception 'Registration rejected: a valid school email is required.' using errcode = '23514';
  end if;

  if split_part(v_email, '@', 1) <> p_student_id then
    raise exception 'Registration rejected: the email must start with the student ID.' using errcode = '23514';
  end if;

  select s.value into v_domain from public.app_settings s where s.key = 'allowed_email_domain';
  v_domain := lower(btrim(coalesce(v_domain, '')));

  if v_domain <> '' and split_part(v_email, '@', 2) <> v_domain then
    raise exception 'Registration rejected: use your school email address (@%).', v_domain using errcode = '23514';
  end if;
end;
$$;

revoke all on function public.assert_valid_school_email(text, text) from public, anon, authenticated;

create function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_username text := btrim(coalesce(v_meta ->> 'username', ''));
  v_student_id text := btrim(coalesce(v_meta ->> 'student_id', ''));
  v_type_text text := lower(btrim(coalesce(v_meta ->> 'user_type', '')));
  v_user_type public.user_type;
begin
  if v_username !~ '^[A-Za-z0-9_.]{3,20}$' then
    raise exception 'Registration rejected: invalid username.' using errcode = '23514';
  end if;

  if v_student_id !~ '^[0-9]{7}$' then
    raise exception 'Registration rejected: the student ID must be exactly seven digits.' using errcode = '23514';
  end if;

  if v_type_text not in ('student', 'staff', 'teacher') then
    raise exception 'Registration rejected: invalid user type.' using errcode = '23514';
  end if;
  v_user_type := v_type_text::public.user_type;

  perform public.assert_valid_school_email(new.email, v_student_id);

  insert into public.profiles (id, username, user_type)
  values (new.id, v_username, v_user_type);

  -- The role comes from the chosen user type and NOTHING else. A "role" field in the sign-up
  -- data is ignored, so nobody can register themselves as an administrator.
  insert into public.profile_private (id, student_id, email, role)
  values (new.id, v_student_id, lower(btrim(new.email)), v_type_text::public.app_role);

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep the private copy of the email in step when someone changes their email, and apply the
-- same rules so the change cannot be used to slip past the student ID or domain check.
create function public.handle_user_email_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_student_id text;
begin
  select p.student_id into v_student_id from public.profile_private p where p.id = new.id;

  if v_student_id is not null then
    perform public.assert_valid_school_email(new.email, v_student_id);
    update public.profile_private set email = lower(btrim(new.email)) where id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function public.handle_user_email_change() from public, anon, authenticated;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- ---------- Role and account management (administrators only) ----------

create function public.set_user_role(target_user uuid, new_role public.app_role)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.app_role;
  v_other_super_admins integer;
begin
  if (select auth.uid()) is null or not public.is_super_admin() then
    raise exception 'Only a super admin can change roles.' using errcode = '42501';
  end if;

  select p.role into v_old from public.profile_private p where p.id = target_user for update;
  if not found then
    raise exception 'User not found.' using errcode = 'P0002';
  end if;

  if v_old = new_role then
    return;
  end if;

  if v_old = 'super_admin' then
    select count(*) into v_other_super_admins
      from public.profile_private p
     where p.role = 'super_admin' and p.status = 'active' and p.id <> target_user;

    if v_other_super_admins = 0 then
      raise exception 'There must always be at least one active super admin.' using errcode = '23514';
    end if;
  end if;

  update public.profile_private set role = new_role where id = target_user;

  perform public.write_activity_log(
    (select auth.uid()), 'administrator', 'role_changed', 'user', target_user,
    jsonb_build_object('from', v_old, 'to', new_role)
  );
end;
$$;

create function public.set_account_status(target_user uuid, new_status public.account_status)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_target_role public.app_role;
  v_old public.account_status;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can suspend or restore accounts.' using errcode = '42501';
  end if;

  if target_user = (select auth.uid()) then
    raise exception 'You cannot change the status of your own account.' using errcode = '42501';
  end if;

  select p.role, p.status into v_target_role, v_old
    from public.profile_private p where p.id = target_user for update;
  if not found then
    raise exception 'User not found.' using errcode = 'P0002';
  end if;

  -- Administrators can manage ordinary users. Only a super admin can touch another administrator.
  if v_target_role in ('admin', 'super_admin') and not public.is_super_admin() then
    raise exception 'Only a super admin can change the status of an administrator.' using errcode = '42501';
  end if;

  if v_old = new_status then
    return;
  end if;

  update public.profile_private set status = new_status where id = target_user;

  perform public.write_activity_log(
    (select auth.uid()), 'administrator',
    case new_status when 'suspended' then 'account_suspended' else 'account_restored' end,
    'user', target_user, jsonb_build_object('from', v_old, 'to', new_status)
  );
end;
$$;

revoke all on function public.set_user_role(uuid, public.app_role) from public, anon, authenticated;
revoke all on function public.set_account_status(uuid, public.account_status) from public, anon, authenticated;
grant execute on function public.set_user_role(uuid, public.app_role) to authenticated;
grant execute on function public.set_account_status(uuid, public.account_status) to authenticated;

-- ---------- Privileges and policies ----------

alter table public.avatars enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;

revoke all on public.avatars from anon, authenticated;
revoke all on public.profiles from anon, authenticated;
revoke all on public.profile_private from anon, authenticated;

-- avatars: everyone signed in can see the active choices; only administrators manage them.
grant select, insert, update, delete on public.avatars to authenticated;

create policy avatars_select on public.avatars
  for select to authenticated
  using (is_active or (select public.is_admin()));

create policy avatars_admin_insert on public.avatars
  for insert to authenticated
  with check ((select public.is_admin()));

create policy avatars_admin_update on public.avatars
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy avatars_admin_delete on public.avatars
  for delete to authenticated
  using ((select public.is_admin()));

-- profiles: any signed-in user can read the public fields. A user can edit only their own username
-- and avatar. The column grant below is what stops them touching user_type or id.
grant select on public.profiles to authenticated;
grant update (username, avatar_id) on public.profiles to authenticated;

create policy profiles_select on public.profiles
  for select to authenticated
  using (true);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select public.is_active_user()))
  with check (
    id = (select auth.uid())
    and (avatar_id is null or exists (select 1 from public.avatars a where a.id = avatar_id and a.is_active))
  );

-- profile_private: read-only for the API. The owner sees their own row, administrators see all.
-- There is deliberately no insert, update or delete grant, so no browser request can change a role.
grant select on public.profile_private to authenticated;

create policy profile_private_select on public.profile_private
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

-- app_settings (created in migration 1): super admins only.
create policy app_settings_select on public.app_settings
  for select to authenticated
  using ((select public.is_super_admin()));

create policy app_settings_update on public.app_settings
  for update to authenticated
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));

-- =====================================================================
-- 20261127000003_categories_reports_images.sql
-- =====================================================================
-- CUAgain Phase 3, migration 3 of 7: categories, lost and found reports, report images.

-- ---------- Categories ----------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  label text not null check (char_length(label) between 1 and 60),
  examples text,
  -- Photos of items in a restricted category (for example IDs) are never shown to the public.
  restricts_public_image boolean not null default false,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.categories enable row level security;
revoke all on public.categories from anon, authenticated;
grant select, insert, update, delete on public.categories to authenticated;

create policy categories_select on public.categories
  for select to authenticated
  using (is_active or (select public.is_admin()));

create policy categories_admin_insert on public.categories
  for insert to authenticated with check ((select public.is_admin()));
create policy categories_admin_update on public.categories
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy categories_admin_delete on public.categories
  for delete to authenticated using ((select public.is_admin()));

-- ---------- Reports ----------

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  type public.report_type not null,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  category_id uuid not null references public.categories (id),
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  identifying_characteristics text check (identifying_characteristics is null or char_length(identifying_characteristics) <= 1000),
  location text not null check (char_length(btrim(location)) between 2 and 160),
  -- The date the item was lost or found.
  occurred_on date not null,
  status public.report_status not null default 'open',
  -- Set by administrators when moderating. Hidden reports stay visible to their owner and to admins.
  is_hidden boolean not null default false,
  moderation_note text,
  -- Found reports only: has the physical item been handed to the designated office?
  handed_to_office boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reports_handover_only_for_found check (type = 'found' or handed_to_office = false)
);

create index reports_browse_idx on public.reports (type, status, created_at desc);
create index reports_category_idx on public.reports (category_id);
create index reports_reporter_idx on public.reports (reporter_id);
create index reports_occurred_on_idx on public.reports (occurred_on);

create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function public.set_updated_at();

-- Rules that CHECK constraints cannot express (they involve other tables or today's date).
create function public.validate_report()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_active boolean;
begin
  -- A report cannot describe an event in the future. One day of slack covers time zone differences.
  if new.occurred_on > current_date + 1 then
    raise exception 'The date cannot be in the future.' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' or new.category_id is distinct from old.category_id then
    select c.is_active into v_active from public.categories c where c.id = new.category_id;
    if v_active is distinct from true then
      raise exception 'Choose an available category.' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.validate_report() from public, anon, authenticated;

create trigger reports_validate
  before insert or update on public.reports
  for each row execute function public.validate_report();

alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant select, insert, delete on public.reports to authenticated;
-- Owners can edit only these descriptive columns. status, is_hidden, reporter_id, type and the
-- moderation fields are not in this list, so a browser request cannot change them.
grant update (title, category_id, description, identifying_characteristics, location, occurred_on, handed_to_office)
  on public.reports to authenticated;

create policy reports_select on public.reports
  for select to authenticated
  using (not is_hidden or reporter_id = (select auth.uid()) or (select public.is_admin()));

create policy reports_insert on public.reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (select public.is_active_user())
    and status = 'open'
    and not is_hidden
    and moderation_note is null
    and resolved_at is null
  );

-- Owners may edit their report only while it is still open.
create policy reports_update_own on public.reports
  for update to authenticated
  using (reporter_id = (select auth.uid()) and status = 'open' and (select public.is_active_user()))
  with check (reporter_id = (select auth.uid()) and status = 'open');

create policy reports_delete on public.reports
  for delete to authenticated
  using ((reporter_id = (select auth.uid()) and status = 'open') or (select public.is_admin()));

-- Administrator actions on reports.
create function public.admin_set_report_status(p_report_id uuid, p_status public.report_status)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.report_status;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can change a report status.' using errcode = '42501';
  end if;

  select r.status into v_old from public.reports r where r.id = p_report_id for update;
  if not found then
    raise exception 'Report not found.' using errcode = 'P0002';
  end if;

  if v_old = p_status then
    return;
  end if;

  update public.reports
     set status = p_status,
         resolved_at = case when p_status = 'completed' then now() else null end
   where id = p_report_id;

  perform public.write_activity_log(
    (select auth.uid()), 'report', 'status_changed', 'report', p_report_id,
    jsonb_build_object('from', v_old, 'to', p_status)
  );
end;
$$;

create function public.admin_set_report_hidden(p_report_id uuid, p_hidden boolean, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can moderate a report.' using errcode = '42501';
  end if;

  update public.reports
     set is_hidden = p_hidden,
         moderation_note = case when p_hidden then nullif(btrim(p_note), '') else null end
   where id = p_report_id;

  if not found then
    raise exception 'Report not found.' using errcode = 'P0002';
  end if;

  perform public.write_activity_log(
    (select auth.uid()), 'report',
    case when p_hidden then 'report_hidden' else 'report_unhidden' end,
    'report', p_report_id, '{}'::jsonb
  );
end;
$$;

revoke all on function public.admin_set_report_status(uuid, public.report_status) from public, anon, authenticated;
revoke all on function public.admin_set_report_hidden(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_set_report_status(uuid, public.report_status) to authenticated;
grant execute on function public.admin_set_report_hidden(uuid, boolean, text) to authenticated;

-- ---------- Report images ----------
-- Only the storage PATH and metadata are stored here. The files themselves go in Supabase Storage,
-- whose own access rules are added in Phase 4 together with the upload screens.

create table public.item_images (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  uploaded_by uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null unique check (char_length(storage_path) between 1 and 500),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  is_primary boolean not null default false,
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

create index item_images_report_idx on public.item_images (report_id);
create unique index item_images_one_primary_idx on public.item_images (report_id) where is_primary;

create function public.prepare_item_image()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_restricted boolean;
  v_count integer;
begin
  select c.restricts_public_image into v_restricted
    from public.reports r join public.categories c on c.id = r.category_id
   where r.id = new.report_id;

  -- Photos in a restricted category (for example IDs) can never be made public, whatever the request says.
  if coalesce(v_restricted, false) then
    new.is_public := false;
  end if;

  select count(*) into v_count from public.item_images i where i.report_id = new.report_id;
  if v_count >= 5 then
    raise exception 'A report can have at most 5 photos.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.prepare_item_image() from public, anon, authenticated;

create trigger item_images_prepare
  before insert on public.item_images
  for each row execute function public.prepare_item_image();

alter table public.item_images enable row level security;
revoke all on public.item_images from anon, authenticated;
grant select, insert, delete on public.item_images to authenticated;

-- The inner "from reports" is itself filtered by the reports policy, so an image is never
-- visible when its report is not. Non-public images are limited to the report owner and admins.
create policy item_images_select on public.item_images
  for select to authenticated
  using (
    exists (select 1 from public.reports r where r.id = report_id)
    and (
      is_public
      or exists (select 1 from public.reports r where r.id = report_id and r.reporter_id = (select auth.uid()))
      or (select public.is_admin())
    )
  );

create policy item_images_insert on public.item_images
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (select public.is_active_user())
    and exists (
      select 1 from public.reports r
       where r.id = report_id and r.reporter_id = (select auth.uid()) and r.status = 'open'
    )
  );

create policy item_images_delete on public.item_images
  for delete to authenticated
  using (uploaded_by = (select auth.uid()) or (select public.is_admin()));

-- =====================================================================
-- 20261127000004_claims.sql
-- =====================================================================
-- CUAgain Phase 3, migration 4 of 7: ownership claims and private claim evidence.
--
-- Phase 3 creates the tables and the rules about who can see and create claims. The review
-- workflow itself (approve, reject, request more information, confirm handover) is built in
-- Phase 5 as administrator-only functions. Until then, nobody can change a claim's status.

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  claimant_id uuid not null references public.profiles (id) on delete cascade,
  explanation text not null check (char_length(btrim(explanation)) between 10 and 2000),
  status public.claim_status not null default 'pending',
  reviewer_id uuid references public.profiles (id) on delete set null,
  -- Visible to the claimant, so keep it to the decision and next steps.
  decision_note text,
  reviewed_at timestamptz,
  approved_at timestamptz,
  completed_at timestamptz,
  handover_confirmed_by uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Business rule: users cannot review or complete their own claims.
  constraint claims_reviewer_not_claimant check (reviewer_id is null or reviewer_id <> claimant_id),
  constraint claims_handover_not_claimant check (handover_confirmed_by is null or handover_confirmed_by <> claimant_id)
);

-- One live claim per person per item. A rejected or cancelled claim does not block a new one.
create unique index claims_one_active_per_person_idx
  on public.claims (report_id, claimant_id)
  where status not in ('rejected', 'cancelled');

create index claims_report_idx on public.claims (report_id);
create index claims_claimant_idx on public.claims (claimant_id);
create index claims_status_idx on public.claims (status);

create trigger claims_set_updated_at
  before update on public.claims
  for each row execute function public.set_updated_at();

create function public.validate_new_claim()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_report public.reports%rowtype;
begin
  select * into v_report from public.reports r where r.id = new.report_id;

  if not found or v_report.is_hidden then
    raise exception 'This item is not available to claim.' using errcode = '23514';
  end if;

  if v_report.type <> 'found' then
    raise exception 'Only found items can be claimed.' using errcode = '23514';
  end if;

  if v_report.reporter_id = new.claimant_id then
    raise exception 'You cannot claim an item you reported yourself.' using errcode = '23514';
  end if;

  -- A completed item must not stay open to competing claims. An already-claimed one is closed too.
  if v_report.status not in ('open', 'under_review') then
    raise exception 'This item is no longer available to claim.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_new_claim() from public, anon, authenticated;

create trigger claims_validate_new
  before insert on public.claims
  for each row execute function public.validate_new_claim();

alter table public.claims enable row level security;
revoke all on public.claims from anon, authenticated;
grant select, insert on public.claims to authenticated;
-- A claimant may add detail to their explanation while the claim is still open. Nothing else is editable.
grant update (explanation) on public.claims to authenticated;

-- Only the claimant and administrators can see a claim. The person who reported the found item
-- cannot: that keeps ownership evidence away from anyone who could use it to impersonate the owner.
create policy claims_select on public.claims
  for select to authenticated
  using (claimant_id = (select auth.uid()) or (select public.is_admin()));

create policy claims_insert on public.claims
  for insert to authenticated
  with check (
    claimant_id = (select auth.uid())
    and (select public.is_active_user())
    and status = 'pending'
    and reviewer_id is null
    and decision_note is null
    and reviewed_at is null
    and approved_at is null
    and completed_at is null
    and cancelled_at is null
    and handover_confirmed_by is null
  );

create policy claims_update_own on public.claims
  for update to authenticated
  using (
    claimant_id = (select auth.uid())
    and status in ('pending', 'more_info_required')
    and (select public.is_active_user())
  )
  with check (claimant_id = (select auth.uid()));

-- A claimant can withdraw their own claim.
create function public.cancel_my_claim(p_claim_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_status public.claim_status;
begin
  select c.status into v_status
    from public.claims c
   where c.id = p_claim_id and c.claimant_id = (select auth.uid())
   for update;

  if not found then
    raise exception 'Claim not found.' using errcode = 'P0002';
  end if;

  if v_status not in ('pending', 'under_review', 'more_info_required') then
    raise exception 'This claim can no longer be cancelled.' using errcode = '23514';
  end if;

  update public.claims set status = 'cancelled', cancelled_at = now() where id = p_claim_id;

  perform public.write_activity_log(
    (select auth.uid()), 'claim', 'claim_cancelled', 'claim', p_claim_id,
    jsonb_build_object('from', v_status)
  );
end;
$$;

revoke all on function public.cancel_my_claim(uuid) from public, anon, authenticated;
grant execute on function public.cancel_my_claim(uuid) to authenticated;

-- ---------- Claim evidence (private) ----------

create table public.claim_evidence (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims (id) on delete cascade,
  uploaded_by uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null unique check (char_length(storage_path) between 1 and 500),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  description text check (description is null or char_length(description) <= 500),
  created_at timestamptz not null default now()
);

create index claim_evidence_claim_idx on public.claim_evidence (claim_id);

alter table public.claim_evidence enable row level security;
revoke all on public.claim_evidence from anon, authenticated;
grant select, insert, delete on public.claim_evidence to authenticated;

-- The inner "from claims" is filtered by the claims policy, so evidence is visible only to the
-- claimant and administrators.
create policy claim_evidence_select on public.claim_evidence
  for select to authenticated
  using (exists (select 1 from public.claims c where c.id = claim_id));

create policy claim_evidence_insert on public.claim_evidence
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (select public.is_active_user())
    and exists (
      select 1 from public.claims c
       where c.id = claim_id
         and c.claimant_id = (select auth.uid())
         and c.status in ('pending', 'more_info_required')
    )
  );

create policy claim_evidence_delete on public.claim_evidence
  for delete to authenticated
  using (
    uploaded_by = (select auth.uid())
    and exists (
      select 1 from public.claims c
       where c.id = claim_id and c.status in ('pending', 'more_info_required')
    )
  );

-- =====================================================================
-- 20261127000005_messaging.sql
-- =====================================================================
-- CUAgain Phase 3, migration 5 of 7: private messaging and the community chat.
--
-- Private chats start with a message REQUEST. Nothing is delivered to the other person's inbox
-- until they accept. Only the two people in a conversation can read it (administrators cannot).

-- ---------- Message requests ----------

create table public.message_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  report_id uuid references public.reports (id) on delete set null,
  intro_message text not null check (char_length(btrim(intro_message)) between 1 and 500),
  status public.message_request_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint message_requests_not_self check (requester_id <> recipient_id)
);

-- Only one waiting request per pair of people in each direction.
create unique index message_requests_one_pending_idx
  on public.message_requests (requester_id, recipient_id) where status = 'pending';
create index message_requests_recipient_idx on public.message_requests (recipient_id, status);

alter table public.message_requests enable row level security;
revoke all on public.message_requests from anon, authenticated;
grant select, insert on public.message_requests to authenticated;

create policy message_requests_select on public.message_requests
  for select to authenticated
  using (requester_id = (select auth.uid()) or recipient_id = (select auth.uid()));

create policy message_requests_insert on public.message_requests
  for insert to authenticated
  with check (
    requester_id = (select auth.uid())
    and (select public.is_active_user())
    and status = 'pending'
    and responded_at is null
  );

-- ---------- Conversations ----------

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.reports (id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index conversation_members_user_idx on public.conversation_members (user_id);

create function public.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
     where m.conversation_id = p_conversation_id and m.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_conversation_member(uuid) from public, anon, authenticated;
grant execute on function public.is_conversation_member(uuid) to authenticated;

alter table public.conversations enable row level security;
revoke all on public.conversations from anon, authenticated;
grant select on public.conversations to authenticated;

create policy conversations_select on public.conversations
  for select to authenticated
  using ((select public.is_conversation_member(id)));

alter table public.conversation_members enable row level security;
revoke all on public.conversation_members from anon, authenticated;
grant select on public.conversation_members to authenticated, service_role;
grant update (last_read_at) on public.conversation_members to authenticated;

create policy conversation_members_select on public.conversation_members
  for select to authenticated
  using ((select public.is_conversation_member(conversation_id)));

create policy conversation_members_update_own on public.conversation_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Answering a request. Accepting creates the conversation for both people.
create function public.respond_to_message_request(p_request_id uuid, p_accept boolean)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_req public.message_requests%rowtype;
  v_conv uuid;
begin
  if (select auth.uid()) is null or not public.is_active_user() then
    raise exception 'You cannot respond to requests right now.' using errcode = '42501';
  end if;

  select * into v_req from public.message_requests
   where id = p_request_id and recipient_id = (select auth.uid()) and status = 'pending'
   for update;

  if not found then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;

  if not p_accept then
    update public.message_requests set status = 'declined', responded_at = now() where id = p_request_id;
    return null;
  end if;

  insert into public.conversations (report_id) values (v_req.report_id) returning id into v_conv;
  insert into public.conversation_members (conversation_id, user_id)
    values (v_conv, v_req.requester_id), (v_conv, v_req.recipient_id);
  insert into public.messages (conversation_id, sender_id, body)
    values (v_conv, v_req.requester_id, v_req.intro_message);

  update public.message_requests set status = 'accepted', responded_at = now() where id = p_request_id;

  return v_conv;
end;
$$;

-- ---------- Messages ----------

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);

create function public.touch_conversation()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;

revoke all on function public.touch_conversation() from public, anon, authenticated;

create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation();

alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;
grant select, insert on public.messages to authenticated;

create policy messages_select on public.messages
  for select to authenticated
  using ((select public.is_conversation_member(conversation_id)));

create policy messages_insert on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select public.is_active_user())
    and (select public.is_conversation_member(conversation_id))
  );

revoke all on function public.respond_to_message_request(uuid, boolean) from public, anon, authenticated;
grant execute on function public.respond_to_message_request(uuid, boolean) to authenticated;

-- ---------- Community chat ----------

create table public.community_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  is_removed boolean not null default false,
  removed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index community_messages_created_idx on public.community_messages (created_at desc);

alter table public.community_messages enable row level security;
revoke all on public.community_messages from anon, authenticated;
grant select, insert on public.community_messages to authenticated;

create policy community_messages_select on public.community_messages
  for select to authenticated
  using (not is_removed or (select public.is_admin()));

create policy community_messages_insert on public.community_messages
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select public.is_active_user())
    and not is_removed
    and removed_by is null
  );

create function public.admin_remove_community_message(p_message_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can remove a message.' using errcode = '42501';
  end if;

  update public.community_messages
     set is_removed = true, removed_by = (select auth.uid())
   where id = p_message_id;

  if not found then
    raise exception 'Message not found.' using errcode = 'P0002';
  end if;

  perform public.write_activity_log(
    (select auth.uid()), 'communication', 'community_message_removed', 'community_message', p_message_id, '{}'::jsonb
  );
end;
$$;

revoke all on function public.admin_remove_community_message(uuid) from public, anon, authenticated;
grant execute on function public.admin_remove_community_message(uuid) to authenticated;

-- =====================================================================
-- 20261127000006_notifications_logs_misc.sql
-- =====================================================================
-- CUAgain Phase 3, migration 6 of 7: notifications, logs, watchlist and feedback.

-- ---------- Notifications ----------
-- Users can read and mark their own. Nobody can create one from the browser: they are created by
-- database functions or server-side code (service role) only.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (char_length(type) between 1 and 60),
  title text not null check (char_length(title) between 1 and 120),
  body text check (body is null or char_length(body) <= 500),
  link text check (link is null or (link like '/%' and link not like '//%')),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, is_read, created_at desc);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;

create policy notifications_select on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete_own on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------- Activity logs ----------
-- Written only by write_activity_log (inside definer functions) or the service role.
-- Only administrators can read. Nobody can edit or delete from the API.

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  category public.log_category not null,
  action text not null check (char_length(action) between 1 and 80),
  target_type text,
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index activity_logs_created_idx on public.activity_logs (created_at desc);
create index activity_logs_category_idx on public.activity_logs (category, created_at desc);

alter table public.activity_logs enable row level security;
revoke all on public.activity_logs from anon, authenticated;
grant select on public.activity_logs to authenticated;

create policy activity_logs_admin_select on public.activity_logs
  for select to authenticated using ((select public.is_admin()));

-- ---------- Error logs ----------

create table public.error_logs (
  id uuid primary key default gen_random_uuid(),
  severity public.error_severity not null default 'error',
  source text not null check (char_length(source) between 1 and 80),
  message text not null check (char_length(message) <= 2000),
  context jsonb not null default '{}'::jsonb,
  resolution public.error_resolution not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index error_logs_created_idx on public.error_logs (created_at desc);

alter table public.error_logs enable row level security;
revoke all on public.error_logs from anon, authenticated;
grant select on public.error_logs to authenticated;
grant update (resolution, resolved_at) on public.error_logs to authenticated;

create policy error_logs_admin_select on public.error_logs
  for select to authenticated using ((select public.is_admin()));
create policy error_logs_admin_update on public.error_logs
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- Watchlist ----------
-- A user can follow a lost-item search by category so they are told about new matching found items.

create table public.watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid references public.categories (id) on delete cascade,
  report_id uuid references public.reports (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint watchlist_has_target check (category_id is not null or report_id is not null)
);

create unique index watchlist_unique_category_idx on public.watchlist (user_id, category_id) where report_id is null;
create unique index watchlist_unique_report_idx on public.watchlist (user_id, report_id) where report_id is not null;

alter table public.watchlist enable row level security;
revoke all on public.watchlist from anon, authenticated;
grant select, insert, delete on public.watchlist to authenticated;

create policy watchlist_select on public.watchlist
  for select to authenticated using (user_id = (select auth.uid()));
create policy watchlist_insert on public.watchlist
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_active_user()));
create policy watchlist_delete on public.watchlist
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------- Feedback ----------
-- Only after the user's own claim is completed, one per claim.

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null unique references public.claims (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 1000),
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant select, insert on public.feedback to authenticated;

create policy feedback_select on public.feedback
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy feedback_insert on public.feedback
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.is_active_user())
    and exists (
      select 1 from public.claims c
       where c.id = claim_id and c.claimant_id = (select auth.uid()) and c.status = 'completed'
    )
  );

-- =====================================================================
-- 20261127000007_seed_data.sql
-- =====================================================================
-- CUAgain Phase 3, migration 7 of 7: starting data (categories and placeholder avatars).

insert into public.categories (slug, label, examples, restricts_public_image, sort_order) values
  ('electronics', 'Electronics', 'Phones, earphones, chargers, calculators, flash drives', false, 1),
  ('accessories', 'Accessories', 'Watches, jewelry, glasses, umbrellas', false, 2),
  ('school-supplies', 'School supplies', 'Notebooks, books, pens, bags, tumblers', false, 3),
  ('identification', 'IDs and cards', 'School ID, license, ATM or library cards', true, 4),
  ('clothing', 'Clothing', 'Jackets, uniforms, caps, scarves', false, 5),
  ('personal-belongings', 'Personal belongings', 'Wallets, keys, lunch boxes', false, 6),
  ('others', 'Others', 'Anything that does not fit above', false, 7);

-- Placeholder avatars. image_path stays empty until real artwork is uploaded.
insert into public.avatars (key, label, sort_order) values
  ('avatar-1', 'Avatar 1', 1),
  ('avatar-2', 'Avatar 2', 2),
  ('avatar-3', 'Avatar 3', 3),
  ('avatar-4', 'Avatar 4', 4),
  ('avatar-5', 'Avatar 5', 5),
  ('avatar-6', 'Avatar 6', 6),
  ('avatar-7', 'Avatar 7', 7),
  ('avatar-8', 'Avatar 8', 8);

-- =====================================================================
-- 20261127000008_storage_and_search.sql
-- =====================================================================
-- CUAgain Phase 4, migration 8: report photo storage and search.
--
-- Photos
--   Files live in a PRIVATE storage bucket called "item-images". Nobody can fetch a file by
--   guessing its address. The app asks for a short-lived signed link, and Storage only agrees if
--   the signed-in user may see the matching row in `item_images`. That row is already protected
--   by the rules from migration 3 (public photos for everyone, ID photos only for the owner and
--   administrators), so file access can never be more open than the data.
--   File names follow  <user id>/<report id>/<random>.<ext>  and a user can only upload into
--   their own <user id> folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy item_images_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'item-images'
    and (
      -- The uploader can always see their own files. Without this they could not clean up a
      -- failed upload, because a delete also needs permission to see the row.
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.item_images i where i.storage_path = name)
    )
  );

create policy item_images_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'item-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_active_user())
  );

-- The uploader can remove their own files (for example when a report is deleted). So can administrators.
create policy item_images_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'item-images'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin()))
  );

-- ---------- Labels: match the roadmap wording ----------

update public.categories set label = 'Identification', examples = 'IDs and school cards' where slug = 'identification';
update public.categories set label = 'Personal belongings', examples = 'Umbrellas and water bottles' where slug = 'personal-belongings';
update public.categories set examples = 'Phones, chargers, laptops' where slug = 'electronics';
update public.categories set examples = 'Watches, jewelry, bags' where slug = 'accessories';
update public.categories set examples = 'Notebooks, pens, calculators' where slug = 'school-supplies';
update public.categories set examples = 'Jackets and uniforms' where slug = 'clothing';

-- ---------- Search ----------
-- Trigram indexes make "contains this text" searches fast even with many reports.

create extension if not exists pg_trgm with schema extensions;

create index reports_title_trgm_idx on public.reports using gin (title extensions.gin_trgm_ops);
create index reports_description_trgm_idx on public.reports using gin (description extensions.gin_trgm_ops);
create index reports_location_trgm_idx on public.reports using gin (location extensions.gin_trgm_ops);

-- One function does keyword search, filtering, sorting and paging. It runs as the CALLER
-- (security invoker), so the reports access rules apply: hidden reports never appear for
-- people who are not allowed to see them. All values are parameters, never pasted into SQL,
-- and % or _ typed by a user are treated as plain characters.
create function public.search_reports(
  p_query text default null,
  p_type public.report_type default null,
  p_category_id uuid default null,
  p_location text default null,
  p_from date default null,
  p_to date default null,
  p_status public.report_status default null,
  p_mine boolean default false,
  p_sort text default 'newest',
  p_limit integer default 12,
  p_offset integer default 0
)
returns table (
  id uuid,
  reporter_id uuid,
  type public.report_type,
  title text,
  category_id uuid,
  category_slug text,
  location text,
  occurred_on date,
  status public.report_status,
  handed_to_office boolean,
  is_hidden boolean,
  created_at timestamptz,
  image_path text,
  total_count bigint
)
language sql stable security invoker
set search_path = ''
as $$
  with params as (
    select
      case when btrim(coalesce(p_query, '')) = '' then null
           else '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' end as q,
      case when btrim(coalesce(p_location, '')) = '' then null
           else '%' || replace(replace(replace(btrim(p_location), '\', '\\'), '%', '\%'), '_', '\_') || '%' end as loc
  )
  select
    r.id, r.reporter_id, r.type, r.title, r.category_id, c.slug, r.location, r.occurred_on,
    r.status, r.handed_to_office, r.is_hidden, r.created_at,
    (select i.storage_path
       from public.item_images i
      where i.report_id = r.id and i.is_public
      order by i.is_primary desc, i.created_at
      limit 1),
    count(*) over ()
  from public.reports r
  join public.categories c on c.id = r.category_id
  cross join params
  where (params.q is null or r.title ilike params.q or r.description ilike params.q)
    and (params.loc is null or r.location ilike params.loc)
    and (p_type is null or r.type = p_type)
    and (p_category_id is null or r.category_id = p_category_id)
    and (p_status is null or r.status = p_status)
    and (p_from is null or r.occurred_on >= p_from)
    and (p_to is null or r.occurred_on <= p_to)
    and (not coalesce(p_mine, false) or r.reporter_id = (select auth.uid()))
  order by
    case when p_sort = 'relevance' and params.q is not null
         then (case when r.title ilike params.q then 0 else 1 end) end asc nulls last,
    case when p_sort = 'date' then r.occurred_on end desc nulls last,
    r.created_at desc
  limit greatest(least(coalesce(p_limit, 12), 50), 1)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke all on function public.search_reports(text, public.report_type, uuid, text, date, date, public.report_status, boolean, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.search_reports(text, public.report_type, uuid, text, date, date, public.report_status, boolean, text, integer, integer)
  to authenticated;

-- =====================================================================
-- 20261128000009_claims_workflow.sql
-- =====================================================================
-- CUAgain Phase 5, migration 9: the claim review and handover workflow.
--
-- Claim life cycle
--   pending -> under_review -> approved -> completed          (happy path)
--   pending / under_review -> more_info_required -> pending     (claimant answers and resubmits)
--   pending / under_review / more_info_required / approved -> rejected   (administrator)
--   pending / under_review / more_info_required / approved -> cancelled  (claimant withdraws)
--
-- Rules enforced here, in the database, not in the screens:
--   * Only an administrator can review a claim, and never their own.
--   * Approval is not the same as handover: "completed" needs a second, separate administrator action.
--   * Every status change is written to claim_events (who, when, from, to, note) and the activity log.
--   * When an item is handed over, the report is closed and every other open claim on it is rejected.
--   * Evidence files live in a private bucket and are readable only by the claimant and administrators.

-- ---------- Safety: file paths must belong to the row that points at them ----------
-- Storage access is decided by "does a visible row point at this path". Without this check, someone
-- could create a row of their own that points at another person's file path and read it.

create or replace function public.prepare_item_image()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_restricted boolean;
  v_count integer;
begin
  if new.storage_path not like new.uploaded_by::text || '/' || new.report_id::text || '/%' then
    raise exception 'The photo location is not valid.' using errcode = '23514';
  end if;

  select c.restricts_public_image into v_restricted
    from public.reports r join public.categories c on c.id = r.category_id
   where r.id = new.report_id;

  if coalesce(v_restricted, false) then
    new.is_public := false;
  end if;

  select count(*) into v_count from public.item_images i where i.report_id = new.report_id;
  if v_count >= 5 then
    raise exception 'A report can have at most 5 photos.' using errcode = '23514';
  end if;

  return new;
end;
$$;

create function public.prepare_claim_evidence()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if new.storage_path not like new.uploaded_by::text || '/' || new.claim_id::text || '/%' then
    raise exception 'The file location is not valid.' using errcode = '23514';
  end if;

  select count(*) into v_count from public.claim_evidence e where e.claim_id = new.claim_id;
  if v_count >= 5 then
    raise exception 'A claim can have at most 5 evidence files.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.prepare_claim_evidence() from public, anon, authenticated;

create trigger claim_evidence_prepare
  before insert on public.claim_evidence
  for each row execute function public.prepare_claim_evidence();

-- ---------- Claim history ----------

create table public.claim_events (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  from_status public.claim_status,
  to_status public.claim_status not null,
  note text,
  created_at timestamptz not null default now()
);

create index claim_events_claim_idx on public.claim_events (claim_id, created_at);

alter table public.claim_events enable row level security;
revoke all on public.claim_events from anon, authenticated;
grant select on public.claim_events to authenticated;

-- The inner "from claims" is filtered by the claims policy: the claimant and administrators only.
-- Nobody can write here from the API; rows are created by the trigger below.
create policy claim_events_select on public.claim_events
  for select to authenticated
  using (exists (select 1 from public.claims c where c.id = claim_id));

-- One live approved/completed claim per item.
create unique index claims_one_approved_per_report_idx
  on public.claims (report_id) where status in ('approved', 'completed');

-- ---------- Keep the report status in step with its claims ----------

create function public.sync_report_status(p_report_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_current public.report_status;
  v_target public.report_status;
begin
  select r.status into v_current from public.reports r where r.id = p_report_id for update;
  if not found or v_current = 'completed' then
    return;
  end if;

  select case
           when exists (select 1 from public.claims c where c.report_id = p_report_id and c.status = 'approved') then 'claimed'
           when exists (select 1 from public.claims c where c.report_id = p_report_id and c.status in ('under_review', 'more_info_required')) then 'under_review'
           else 'open'
         end::public.report_status
    into v_target;

  if v_target is distinct from v_current then
    update public.reports set status = v_target where id = p_report_id;
  end if;
end;
$$;

revoke all on function public.sync_report_status(uuid) from public, anon, authenticated;

-- ---------- Record history and tell people, whichever way a status changed ----------

create function public.record_claim_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_title text;
  v_item text;
  v_admin record;
begin
  select r.title into v_item from public.reports r where r.id = new.report_id;

  if tg_op = 'INSERT' then
    insert into public.claim_events (claim_id, actor_id, from_status, to_status)
    values (new.id, new.claimant_id, null, new.status);

    for v_admin in
      select p.id from public.profile_private p
       where p.role in ('admin', 'super_admin') and p.status = 'active' and p.id <> new.claimant_id
    loop
      insert into public.notifications (user_id, type, title, body, link)
      values (v_admin.id, 'claim_submitted', 'New ownership claim to review',
              left(coalesce(v_item, 'An item'), 200), '/admin/claims/' || new.id);
    end loop;
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.claim_events (claim_id, actor_id, from_status, to_status, note)
    values (
      new.id, (select auth.uid()), old.status, new.status,
      case when new.status in ('cancelled') then null else new.decision_note end
    );

    v_title := case new.status
      when 'under_review' then 'Your claim is under review'
      when 'more_info_required' then 'More information needed for your claim'
      when 'approved' then 'Your claim was approved'
      when 'rejected' then 'Your claim was not approved'
      when 'completed' then 'Handover confirmed'
      else null
    end;

    if v_title is not null then
      insert into public.notifications (user_id, type, title, body, link)
      values (
        new.claimant_id, 'claim_' || new.status::text, v_title,
        left(coalesce(v_item, 'Your item') || coalesce(': ' || nullif(btrim(new.decision_note), ''), ''), 500),
        '/claims/' || new.id
      );
    end if;

    -- The claimant answered a request for more information: tell the reviewer.
    if old.status = 'more_info_required' and new.status = 'pending' and new.reviewer_id is not null then
      insert into public.notifications (user_id, type, title, body, link)
      values (new.reviewer_id, 'claim_resubmitted', 'A claimant sent more information',
              left(coalesce(v_item, 'An item'), 200), '/admin/claims/' || new.id);
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.record_claim_change() from public, anon, authenticated;

create trigger claims_record_change
  after insert or update on public.claims
  for each row execute function public.record_claim_change();

-- ---------- Claimant actions ----------

create or replace function public.cancel_my_claim(p_claim_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_status public.claim_status;
  v_report uuid;
begin
  select c.status, c.report_id into v_status, v_report
    from public.claims c
   where c.id = p_claim_id and c.claimant_id = (select auth.uid())
   for update;

  if not found then
    raise exception 'Claim not found.' using errcode = 'P0002';
  end if;

  if v_status not in ('pending', 'under_review', 'more_info_required', 'approved') then
    raise exception 'This claim can no longer be cancelled.' using errcode = '23514';
  end if;

  update public.claims set status = 'cancelled', cancelled_at = now() where id = p_claim_id;
  perform public.sync_report_status(v_report);

  perform public.write_activity_log(
    (select auth.uid()), 'claim', 'claim_cancelled', 'claim', p_claim_id,
    jsonb_build_object('from', v_status)
  );
end;
$$;

-- Answer a request for more information: optionally improve the explanation, then send it back for review.
create function public.resubmit_my_claim(p_claim_id uuid, p_explanation text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_status public.claim_status;
  v_report uuid;
begin
  if not public.is_active_user() then
    raise exception 'Your account cannot do this.' using errcode = '42501';
  end if;

  select c.status, c.report_id into v_status, v_report
    from public.claims c
   where c.id = p_claim_id and c.claimant_id = (select auth.uid())
   for update;

  if not found then
    raise exception 'Claim not found.' using errcode = 'P0002';
  end if;

  if v_status <> 'more_info_required' then
    raise exception 'This claim is not waiting for more information.' using errcode = '23514';
  end if;

  update public.claims
     set status = 'pending',
         explanation = coalesce(nullif(btrim(p_explanation), ''), explanation)
   where id = p_claim_id;
  perform public.sync_report_status(v_report);

  perform public.write_activity_log(
    (select auth.uid()), 'claim', 'claim_resubmitted', 'claim', p_claim_id, '{}'::jsonb
  );
end;
$$;

-- ---------- Administrator actions ----------

-- Start a review, ask for more information, approve or reject.
create function public.admin_review_claim(
  p_claim_id uuid,
  p_decision public.claim_status,
  p_note text default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_claim public.claims%rowtype;
  v_report_status public.report_status;
  v_note text := nullif(btrim(p_note), '');
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Only an administrator can review a claim.' using errcode = '42501';
  end if;

  if p_decision not in ('under_review', 'more_info_required', 'approved', 'rejected') then
    raise exception 'That is not a review decision.' using errcode = '23514';
  end if;

  select * into v_claim from public.claims c where c.id = p_claim_id for update;
  if not found then
    raise exception 'Claim not found.' using errcode = 'P0002';
  end if;

  if v_claim.claimant_id = v_uid then
    raise exception 'You cannot review your own claim.' using errcode = '42501';
  end if;

  if not (
       (v_claim.status = 'pending' and p_decision in ('under_review', 'more_info_required', 'approved', 'rejected'))
    or (v_claim.status = 'under_review' and p_decision in ('more_info_required', 'approved', 'rejected'))
    or (v_claim.status = 'more_info_required' and p_decision = 'rejected')
    or (v_claim.status = 'approved' and p_decision = 'rejected')
  ) then
    raise exception 'This claim cannot move to that status from where it is now.' using errcode = '23514';
  end if;

  if p_decision <> 'under_review' and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Please write a short note for the claimant.' using errcode = '23514';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'The note is too long (1000 characters at most).' using errcode = '23514';
  end if;

  if p_decision = 'approved' then
    select r.status into v_report_status from public.reports r where r.id = v_claim.report_id for update;
    if v_report_status not in ('open', 'under_review') then
      raise exception 'This item is no longer available.' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.claims c
       where c.report_id = v_claim.report_id and c.id <> v_claim.id and c.status in ('approved', 'completed')
    ) then
      raise exception 'Another claim for this item is already approved.' using errcode = '23514';
    end if;
  end if;

  update public.claims
     set status = p_decision,
         reviewer_id = v_uid,
         decision_note = coalesce(v_note, decision_note),
         reviewed_at = now(),
         approved_at = case when p_decision = 'approved' then now() else approved_at end
   where id = p_claim_id;

  perform public.sync_report_status(v_claim.report_id);

  perform public.write_activity_log(
    v_uid, 'claim', 'claim_' || p_decision::text, 'claim', p_claim_id,
    jsonb_build_object('from', v_claim.status, 'report_id', v_claim.report_id)
  );
end;
$$;

-- Confirm that the item was physically handed to its owner. This closes the report.
create function public.admin_complete_claim(p_claim_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_claim public.claims%rowtype;
  v_reporter uuid;
  v_title text;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Only an administrator can confirm a handover.' using errcode = '42501';
  end if;

  select * into v_claim from public.claims c where c.id = p_claim_id for update;
  if not found then
    raise exception 'Claim not found.' using errcode = 'P0002';
  end if;

  if v_claim.claimant_id = v_uid then
    raise exception 'You cannot confirm the handover of your own claim.' using errcode = '42501';
  end if;

  if v_claim.status <> 'approved' then
    raise exception 'Only an approved claim can be completed.' using errcode = '23514';
  end if;

  update public.claims
     set status = 'completed',
         completed_at = now(),
         handover_confirmed_by = v_uid
   where id = p_claim_id;

  update public.reports
     set status = 'completed', resolved_at = now()
   where id = v_claim.report_id
  returning reporter_id, title into v_reporter, v_title;

  -- Nobody else can still claim this item: close the other open claims.
  update public.claims
     set status = 'rejected',
         decision_note = 'This item has been returned to its owner.',
         reviewer_id = case when claimant_id = v_uid then null else v_uid end,
         reviewed_at = now()
   where report_id = v_claim.report_id
     and id <> p_claim_id
     and status in ('pending', 'under_review', 'more_info_required');

  insert into public.notifications (user_id, type, title, body, link)
  values (v_reporter, 'item_returned', 'The item you found was returned', left(v_title, 200), '/reports/' || v_claim.report_id);

  perform public.write_activity_log(
    v_uid, 'claim', 'claim_completed', 'claim', p_claim_id,
    jsonb_build_object('report_id', v_claim.report_id)
  );
end;
$$;

revoke all on function public.cancel_my_claim(uuid) from public, anon, authenticated;
revoke all on function public.resubmit_my_claim(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_review_claim(uuid, public.claim_status, text) from public, anon, authenticated;
revoke all on function public.admin_complete_claim(uuid) from public, anon, authenticated;
grant execute on function public.cancel_my_claim(uuid) to authenticated;
grant execute on function public.resubmit_my_claim(uuid, text) to authenticated;
grant execute on function public.admin_review_claim(uuid, public.claim_status, text) to authenticated;
grant execute on function public.admin_complete_claim(uuid) to authenticated;

-- ---------- A finder cannot delete a report that has live claims ----------
-- Otherwise deleting the report would silently destroy someone's claim and its history.

create function public.report_has_live_claims(p_report_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  -- Answers only for the report's own finder (and administrators), so this cannot be used to
  -- find out whether somebody else's report has claims.
  select exists (
    select 1 from public.claims c
      join public.reports r on r.id = c.report_id
     where c.report_id = p_report_id
       and c.status not in ('rejected', 'cancelled')
       and (r.reporter_id = (select auth.uid()) or public.is_admin())
  )
$$;

revoke all on function public.report_has_live_claims(uuid) from public, anon, authenticated;
grant execute on function public.report_has_live_claims(uuid) to authenticated;

drop policy reports_delete on public.reports;
create policy reports_delete on public.reports
  for delete to authenticated
  using (
    (reporter_id = (select auth.uid()) and status = 'open' and not (select public.report_has_live_claims(id)))
    or (select public.is_admin())
  );

-- ---------- Private storage for claim evidence ----------
-- File names follow  <user id>/<claim id>/<random>.<ext>

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('claim-evidence', 'claim-evidence', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

-- Readable by the uploader (their own folder) and by anyone who can see the matching evidence row,
-- which is only the claimant and administrators.
create policy claim_evidence_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'claim-evidence'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.claim_evidence e where e.storage_path = name)
    )
  );

create policy claim_evidence_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'claim-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_active_user())
  );

-- A file that is attached to a claim can never be deleted from the API, so evidence cannot be
-- tampered with after submission. Only leftovers of a failed upload (no matching row) can be removed.
create policy claim_evidence_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'claim-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.claim_evidence e where e.storage_path = name)
  );

-- =====================================================================
-- 20261128000010_communication.sql
-- =====================================================================
-- CUAgain Phase 6, migration 10: communication safety, notifications and the email queue.
--
-- What this adds
--   * Blocking, abuse reports, and anti-spam limits for messages and the community chat.
--   * In-app notifications for requests, messages, new reports and new claims.
--   * A queue of emails (email_outbox) that a server-side function sends through Brevo. The in-app
--     notification always exists first, so nothing is lost when an email fails.
--   * Per-person email preferences.
--   * Live updates (Realtime) for messages, community chat and notifications.

-- ---------- Blocking ----------

create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);

create index user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;
grant select, insert, delete on public.user_blocks to authenticated;

-- You can see and manage only your own list. The blocked person cannot see that they were blocked.
create policy user_blocks_select on public.user_blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy user_blocks_insert on public.user_blocks
  for insert to authenticated
  with check (blocker_id = (select auth.uid()) and (select public.is_active_user()));
create policy user_blocks_delete on public.user_blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));

-- True if either person has blocked the other. Internal: used by the rules below.
create function public.are_blocked(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks b
     where (b.blocker_id = p_a and b.blocked_id = p_b) or (b.blocker_id = p_b and b.blocked_id = p_a)
  )
$$;

revoke all on function public.are_blocked(uuid, uuid) from public, anon, authenticated;

-- ---------- Rules for message requests ----------

create function public.guard_message_request()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_pending integer;
begin
  if public.are_blocked(new.requester_id, new.recipient_id) then
    raise exception 'You cannot message this person.' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.profile_private p where p.id = new.recipient_id and p.status = 'active'
  ) then
    raise exception 'This person cannot receive messages right now.' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.conversation_members a
      join public.conversation_members b on b.conversation_id = a.conversation_id
     where a.user_id = new.requester_id and b.user_id = new.recipient_id
  ) then
    raise exception 'You already have a conversation with this person.' using errcode = '23514';
  end if;

  select count(*) into v_pending from public.message_requests r
   where r.requester_id = new.requester_id and r.status = 'pending';
  if v_pending >= 10 then
    raise exception 'You have too many requests waiting for an answer.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_message_request() from public, anon, authenticated;

create trigger message_requests_guard
  before insert on public.message_requests
  for each row execute function public.guard_message_request();

-- ---------- Rules for private messages and the community chat ----------

create function public.guard_private_message()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_recent integer;
begin
  if exists (
    select 1 from public.conversation_members m
     where m.conversation_id = new.conversation_id
       and m.user_id <> new.sender_id
       and public.are_blocked(new.sender_id, m.user_id)
  ) then
    raise exception 'You cannot send messages in this conversation.' using errcode = '23514';
  end if;

  select count(*) into v_recent from public.messages x
   where x.sender_id = new.sender_id and x.created_at > now() - interval '1 minute';
  if v_recent >= 30 then
    raise exception 'You are sending messages too quickly. Please wait a moment.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_private_message() from public, anon, authenticated;

create trigger messages_guard
  before insert on public.messages
  for each row execute function public.guard_private_message();

create function public.guard_community_message()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_recent integer;
begin
  select count(*) into v_recent from public.community_messages x
   where x.author_id = new.author_id and x.created_at > now() - interval '1 minute';
  if v_recent >= 8 then
    raise exception 'You are posting too quickly. Please wait a moment.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_community_message() from public, anon, authenticated;

create trigger community_messages_guard
  before insert on public.community_messages
  for each row execute function public.guard_community_message();

-- ---------- Conversations list (one query: who, last message, unread count) ----------
-- Runs with the caller's permissions, so it can only ever return the caller's own conversations.

create function public.list_my_conversations()
returns table (
  conversation_id uuid,
  report_id uuid,
  other_user_id uuid,
  other_username text,
  last_message text,
  last_message_at timestamptz,
  last_sender_id uuid,
  unread_count integer,
  i_blocked boolean
)
language sql stable security invoker
set search_path = ''
as $$
  select
    c.id,
    c.report_id,
    o.user_id,
    p.username,
    lm.body,
    c.last_message_at,
    lm.sender_id,
    (select count(*)::integer from public.messages x
      where x.conversation_id = c.id and x.sender_id <> me.user_id and x.created_at > me.last_read_at),
    exists (select 1 from public.user_blocks b where b.blocker_id = me.user_id and b.blocked_id = o.user_id)
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  join public.conversation_members o on o.conversation_id = c.id and o.user_id <> me.user_id
  join public.profiles p on p.id = o.user_id
  left join lateral (
    select m.body, m.sender_id from public.messages m
     where m.conversation_id = c.id order by m.created_at desc limit 1
  ) lm on true
  where me.user_id = (select auth.uid())
  order by c.last_message_at desc
$$;

revoke all on function public.list_my_conversations() from public, anon, authenticated;
grant execute on function public.list_my_conversations() to authenticated;

-- ---------- Abuse reports ----------

create table public.abuse_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('community_message', 'private_message', 'user')),
  target_id uuid not null,
  target_user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'scam', 'other')),
  details text check (details is null or char_length(details) <= 500),
  -- A copy of the reported message, kept so administrators can act even if the author deletes it.
  snapshot text check (snapshot is null or char_length(snapshot) <= 2000),
  status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  handled_by uuid references public.profiles (id) on delete set null,
  handled_note text check (handled_note is null or char_length(handled_note) <= 500),
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index abuse_reports_once_idx on public.abuse_reports (reporter_id, kind, target_id);
create index abuse_reports_status_idx on public.abuse_reports (status, created_at);

alter table public.abuse_reports enable row level security;
revoke all on public.abuse_reports from anon, authenticated;
grant select on public.abuse_reports to authenticated;

create policy abuse_reports_select on public.abuse_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));

-- Reporting is the one case where an administrator may see a private message: the person who
-- received it chooses to share that single message. Nothing else in the conversation is exposed.
create function public.report_abuse(
  p_kind text,
  p_target_id uuid,
  p_reason text,
  p_details text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target_user uuid;
  v_snapshot text;
  v_id uuid;
  v_admin record;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Your account cannot do this.' using errcode = '42501';
  end if;

  if p_kind = 'community_message' then
    select m.author_id, m.body into v_target_user, v_snapshot
      from public.community_messages m where m.id = p_target_id and not m.is_removed;
  elsif p_kind = 'private_message' then
    select m.sender_id, m.body into v_target_user, v_snapshot
      from public.messages m
     where m.id = p_target_id and public.is_conversation_member(m.conversation_id);
  elsif p_kind = 'user' then
    select p.id into v_target_user from public.profiles p where p.id = p_target_id;
  else
    raise exception 'That cannot be reported.' using errcode = '23514';
  end if;

  if v_target_user is null then
    raise exception 'Nothing to report was found.' using errcode = 'P0002';
  end if;
  if v_target_user = v_uid then
    raise exception 'You cannot report yourself.' using errcode = '23514';
  end if;

  begin
    insert into public.abuse_reports (reporter_id, kind, target_id, target_user_id, reason, details, snapshot)
    values (v_uid, p_kind, p_target_id, v_target_user, p_reason, nullif(btrim(p_details), ''), v_snapshot)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already reported this.' using errcode = '23514';
  end;

  perform public.write_activity_log(v_uid, 'communication', 'abuse_reported', 'abuse_report', v_id,
                                    jsonb_build_object('kind', p_kind, 'reason', p_reason));

  for v_admin in
    select p.id from public.profile_private p
     where p.role in ('admin', 'super_admin') and p.status = 'active' and p.id <> v_uid
  loop
    insert into public.notifications (user_id, type, title, body, link)
    values (v_admin.id, 'abuse_report', 'New abuse report', 'Someone reported a ' || replace(p_kind, '_', ' ') || '.', '/admin/abuse');
  end loop;

  return v_id;
end;
$$;

create function public.admin_resolve_abuse_report(p_report_id uuid, p_status text, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_note text := nullif(btrim(p_note), '');
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Only an administrator can handle abuse reports.' using errcode = '42501';
  end if;
  if p_status not in ('dismissed', 'actioned') then
    raise exception 'That is not a valid outcome.' using errcode = '23514';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'The note is too long (500 characters at most).' using errcode = '23514';
  end if;

  update public.abuse_reports
     set status = p_status, handled_by = v_uid, handled_note = v_note, handled_at = now()
   where id = p_report_id and status = 'open';

  if not found then
    raise exception 'This report was not found or has already been handled.' using errcode = 'P0002';
  end if;

  perform public.write_activity_log(v_uid, 'communication', 'abuse_report_' || p_status, 'abuse_report', p_report_id, '{}'::jsonb);
end;
$$;

revoke all on function public.report_abuse(text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_resolve_abuse_report(uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_abuse(text, uuid, text, text) to authenticated;
grant execute on function public.admin_resolve_abuse_report(uuid, text, text) to authenticated;

-- ---------- Accepting a request now tells the requester ----------

create or replace function public.respond_to_message_request(p_request_id uuid, p_accept boolean)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_req public.message_requests%rowtype;
  v_conv uuid;
  v_name text;
begin
  if (select auth.uid()) is null or not public.is_active_user() then
    raise exception 'You cannot respond to requests right now.' using errcode = '42501';
  end if;

  select * into v_req from public.message_requests
   where id = p_request_id and recipient_id = (select auth.uid()) and status = 'pending'
   for update;

  if not found then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;

  if not p_accept then
    update public.message_requests set status = 'declined', responded_at = now() where id = p_request_id;
    return null;
  end if;

  if public.are_blocked(v_req.requester_id, v_req.recipient_id) then
    raise exception 'You cannot message this person.' using errcode = '23514';
  end if;

  insert into public.conversations (report_id) values (v_req.report_id) returning id into v_conv;
  insert into public.conversation_members (conversation_id, user_id)
    values (v_conv, v_req.requester_id), (v_conv, v_req.recipient_id);

  -- The opening message should not create a "new message" alert for the person who just accepted.
  perform set_config('cuagain.skip_message_notify', '1', true);
  insert into public.messages (conversation_id, sender_id, body)
    values (v_conv, v_req.requester_id, v_req.intro_message);
  perform set_config('cuagain.skip_message_notify', '', true);

  update public.message_requests set status = 'accepted', responded_at = now() where id = p_request_id;

  select p.username into v_name from public.profiles p where p.id = v_req.recipient_id;
  insert into public.notifications (user_id, type, title, body, link)
  values (v_req.requester_id, 'message_request_accepted', 'Your message request was accepted',
          left(coalesce(v_name, 'Someone') || ' accepted your request.', 200), '/messages/' || v_conv);

  return v_conv;
end;
$$;

-- ---------- In-app notifications for messages ----------

create function public.notify_message_request()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  select p.username into v_name from public.profiles p where p.id = new.requester_id;
  insert into public.notifications (user_id, type, title, body, link)
  values (new.recipient_id, 'message_request', 'New message request',
          left(coalesce(v_name, 'Someone') || ' would like to message you.', 200), '/messages?tab=requests');
  return new;
end;
$$;

revoke all on function public.notify_message_request() from public, anon, authenticated;

create trigger message_requests_notify
  after insert on public.message_requests
  for each row execute function public.notify_message_request();

create function public.notify_new_message()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text;
  v_member record;
  v_link text := '/messages/' || new.conversation_id;
begin
  if coalesce(current_setting('cuagain.skip_message_notify', true), '') = '1' then
    return new;
  end if;

  select p.username into v_name from public.profiles p where p.id = new.sender_id;

  for v_member in
    select m.user_id from public.conversation_members m
     where m.conversation_id = new.conversation_id and m.user_id <> new.sender_id
  loop
    -- One alert per conversation until it is read, so a busy chat does not flood the list or inbox.
    update public.notifications n
       set created_at = now(), title = left('New message from ' || coalesce(v_name, 'someone'), 120)
     where n.user_id = v_member.user_id and n.type = 'new_message' and n.link = v_link and not n.is_read;

    if not found then
      insert into public.notifications (user_id, type, title, body, link)
      values (v_member.user_id, 'new_message', left('New message from ' || coalesce(v_name, 'someone'), 120),
              'Open the conversation to read it.', v_link);
    end if;
  end loop;

  return new;
end;
$$;

revoke all on function public.notify_new_message() from public, anon, authenticated;

create trigger messages_notify
  after insert on public.messages
  for each row execute function public.notify_new_message();

-- ---------- In-app notifications for reports and claims ----------

create function public.notify_report_submitted()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, title, body, link)
  values (new.reporter_id, 'report_submitted', 'Report submitted', left(new.title, 200), '/reports/' || new.id);
  return new;
end;
$$;

revoke all on function public.notify_report_submitted() from public, anon, authenticated;

create trigger reports_notify_submitted
  after insert on public.reports
  for each row execute function public.notify_report_submitted();

-- Same function as before, plus: the finder is told that someone claimed their item.
create or replace function public.record_claim_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_title text;
  v_item text;
  v_finder uuid;
  v_admin record;
begin
  select r.title, r.reporter_id into v_item, v_finder from public.reports r where r.id = new.report_id;

  if tg_op = 'INSERT' then
    insert into public.claim_events (claim_id, actor_id, from_status, to_status)
    values (new.id, new.claimant_id, null, new.status);

    if v_finder is not null and v_finder <> new.claimant_id then
      insert into public.notifications (user_id, type, title, body, link)
      values (v_finder, 'claim_received', 'Someone claimed an item you found',
              left(coalesce(v_item, 'An item'), 200), '/reports/' || new.report_id);
    end if;

    for v_admin in
      select p.id from public.profile_private p
       where p.role in ('admin', 'super_admin') and p.status = 'active'
         and p.id <> new.claimant_id and p.id is distinct from v_finder
    loop
      insert into public.notifications (user_id, type, title, body, link)
      values (v_admin.id, 'claim_submitted', 'New ownership claim to review',
              left(coalesce(v_item, 'An item'), 200), '/admin/claims/' || new.id);
    end loop;
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.claim_events (claim_id, actor_id, from_status, to_status, note)
    values (
      new.id, (select auth.uid()), old.status, new.status,
      case when new.status in ('cancelled') then null else new.decision_note end
    );

    v_title := case new.status
      when 'under_review' then 'Your claim is under review'
      when 'more_info_required' then 'More information needed for your claim'
      when 'approved' then 'Your claim was approved'
      when 'rejected' then 'Your claim was not approved'
      when 'completed' then 'Handover confirmed'
      else null
    end;

    if v_title is not null then
      insert into public.notifications (user_id, type, title, body, link)
      values (
        new.claimant_id, 'claim_' || new.status::text, v_title,
        left(coalesce(v_item, 'Your item') || coalesce(': ' || nullif(btrim(new.decision_note), ''), ''), 500),
        '/claims/' || new.id
      );
    end if;

    if old.status = 'more_info_required' and new.status = 'pending' and new.reviewer_id is not null then
      insert into public.notifications (user_id, type, title, body, link)
      values (new.reviewer_id, 'claim_resubmitted', 'A claimant sent more information',
              left(coalesce(v_item, 'An item'), 200), '/admin/claims/' || new.id);
    end if;
  end if;

  return new;
end;
$$;

-- ---------- Email preferences and the email queue ----------

create table public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- Reports, claims and returned items. On unless the person turns it off.
  email_updates boolean not null default true,
  -- Message requests and new private messages. Off unless the person turns it on.
  email_messages boolean not null default false,
  updated_at timestamptz not null default now()
);

create trigger notification_preferences_set_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from anon, authenticated;
grant select, insert, update on public.notification_preferences to authenticated;

create policy notification_preferences_select on public.notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_preferences_insert on public.notification_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_preferences_update on public.notification_preferences
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null unique references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  template text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts integer not null default 0,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index email_outbox_pending_idx on public.email_outbox (created_at) where status = 'pending';

-- Only the server-side sender (service role) and administrators who monitor delivery can see it.
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;
grant select on public.email_outbox to authenticated;
grant select, update on public.email_outbox to service_role;

create policy email_outbox_admin_select on public.email_outbox
  for select to authenticated using ((select public.is_admin()));

-- Decides, for every new notification, whether an email should follow.
create function public.enqueue_notification_email()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_updates constant text[] := array[
    'report_submitted', 'claim_received', 'claim_submitted', 'claim_resubmitted',
    'claim_approved', 'claim_rejected', 'claim_more_info_required', 'claim_completed', 'item_returned'
  ];
  v_messages constant text[] := array['message_request', 'message_request_accepted', 'new_message'];
  v_prefs public.notification_preferences%rowtype;
  v_wanted boolean := false;
begin
  select * into v_prefs from public.notification_preferences p where p.user_id = new.user_id;

  if new.type = any (v_updates) then
    v_wanted := coalesce(v_prefs.email_updates, true);
  elsif new.type = any (v_messages) then
    v_wanted := coalesce(v_prefs.email_messages, false);
  end if;

  if v_wanted and exists (
    select 1 from public.profile_private p where p.id = new.user_id and p.status = 'active'
  ) then
    insert into public.email_outbox (notification_id, user_id, template) values (new.id, new.user_id, new.type);
  end if;

  return new;
end;
$$;

revoke all on function public.enqueue_notification_email() from public, anon, authenticated;

create trigger notifications_enqueue_email
  after insert on public.notifications
  for each row execute function public.enqueue_notification_email();

-- ---------- Live updates ----------
-- Realtime sends a change only to people whose Row Level Security allows them to read that row.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.community_messages, public.notifications;
  end if;
end $$;

-- =====================================================================
-- 20261128000011_email_worker.sql
-- =====================================================================
-- Phase 6: a narrow, server-only door for the email worker.
-- The worker (an Edge Function using the service-role key) must not be able to read whole tables
-- such as profile_private. It may only call this function, which hands out a small batch of
-- pending emails together with the few fields needed to write each one.

create function public.claim_pending_emails(p_limit integer default 20)
returns table (
  outbox_id uuid,
  template text,
  attempts integer,
  to_email text,
  to_name text,
  title text,
  body text,
  link text
)
language plpgsql security definer
set search_path = ''
as $$
begin
  return query
  with picked as (
    select o.id
      from public.email_outbox o
     where o.status = 'pending' and o.attempts < 5
     order by o.created_at
     limit least(greatest(coalesce(p_limit, 20), 1), 50)
       for update skip locked
  ),
  bumped as (
    update public.email_outbox o
       set attempts = o.attempts + 1
      from picked
     where o.id = picked.id
    returning o.id, o.notification_id, o.user_id, o.template, o.attempts
  )
  select b.id, b.template, b.attempts, pp.email, p.username, n.title, n.body, n.link
    from bumped b
    join public.notifications n on n.id = b.notification_id
    join public.profile_private pp on pp.id = b.user_id
    join public.profiles p on p.id = b.user_id;
end;
$$;

revoke all on function public.claim_pending_emails(integer) from public, anon, authenticated;
grant execute on function public.claim_pending_emails(integer) to service_role;

-- =====================================================================
-- 20261128000012_admin_monitoring.sql
-- =====================================================================
-- Phase 7: administrator dashboard, user and report management, analytics, error monitoring.
-- Every function here checks who is calling inside the function. The screens only hide things.

-- ---------- Dashboard numbers ----------
-- "Pending claims" means claims still waiting for a decision (pending, under review, or waiting
-- for more information). "Found this month" uses the Philippine calendar month. "Unclaimed"
-- means a visible found report that is still open, has no active claim on it, and whose
-- report date (created_at, the day it was posted) is more than five days ago.

create function public.admin_dashboard_stats()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can open the dashboard.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'total_users', (select count(*) from public.profiles),
    'suspended_users', (select count(*) from public.profile_private p where p.status = 'suspended'),
    'total_reports', (select count(*) from public.reports),
    'lost_reports', (select count(*) from public.reports r where r.type = 'lost'),
    'found_reports', (select count(*) from public.reports r where r.type = 'found'),
    'recovered_items', (select count(*) from public.reports r where r.status = 'completed'),
    'pending_claims', (select count(*) from public.claims c where c.status in ('pending', 'under_review', 'more_info_required')),
    'claims_to_review', (select count(*) from public.claims c where c.status = 'pending'),
    'found_this_month', (select count(*) from public.reports r where r.type = 'found' and r.created_at >= v_month_start),
    'unclaimed_over_5_days', (select count(*) from public.reports r
                               where r.type = 'found' and r.status = 'open' and not r.is_hidden
                                 and r.created_at < now() - interval '5 days'
                                 and not exists (select 1 from public.claims c
                                                  where c.report_id = r.id
                                                    and c.status in ('pending', 'under_review', 'more_info_required', 'approved'))),
    'open_abuse_reports', (select count(*) from public.abuse_reports a where a.status = 'open'),
    'open_errors', (select count(*) from public.error_logs e
                     where e.resolution in ('open', 'investigating') and e.severity in ('error', 'critical')),
    'emails_failed', (select count(*) from public.email_outbox o where o.status = 'failed'),
    'emails_pending', (select count(*) from public.email_outbox o where o.status = 'pending')
  );
end;
$$;

-- ---------- Analytics ----------
-- Average recovery time = (time the claim was completed - time the FOUND report was posted),
-- averaged over all completed recoveries, returned in hours. The screen shows hours or days.

create function public.admin_analytics(p_weeks integer default 8)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_weeks integer := least(greatest(coalesce(p_weeks, 8), 4), 26);
  v_first timestamptz;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can open analytics.' using errcode = '42501';
  end if;

  v_first := date_trunc('week', now()) - ((v_weeks - 1) * interval '1 week');

  return jsonb_build_object(
    'weeks', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'week_start', w.d::date,
               'lost', (select count(*) from public.reports r where r.type = 'lost' and r.created_at >= w.d and r.created_at < w.d + interval '1 week'),
               'found', (select count(*) from public.reports r where r.type = 'found' and r.created_at >= w.d and r.created_at < w.d + interval '1 week'),
               'recovered', (select count(*) from public.claims c where c.status = 'completed' and c.completed_at >= w.d and c.completed_at < w.d + interval '1 week')
             ) order by w.d), '[]'::jsonb)
        from generate_series(v_first, date_trunc('week', now()), interval '1 week') as w(d)
    ),
    'categories', (
      select coalesce(jsonb_agg(jsonb_build_object('label', x.label, 'count', x.n) order by x.n desc, x.label), '[]'::jsonb)
        from (select c.label, count(r.id) as n
                from public.categories c left join public.reports r on r.category_id = c.id
               group by c.id, c.label) x
    ),
    'claims_by_status', (
      select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
        from (select c.status::text as status, count(*) as n from public.claims c group by c.status) s
    ),
    'recovery', (
      select jsonb_build_object(
               'completed', count(*),
               'average_hours', round((avg(extract(epoch from (c.completed_at - r.created_at)) / 3600.0))::numeric, 1),
               'start_event', 'The day the found report was posted'
             )
        from public.claims c join public.reports r on r.id = c.report_id
       where c.status = 'completed' and c.completed_at is not null
    )
  );
end;
$$;

-- ---------- User management ----------

create function public.admin_list_users(
  p_search text default null,
  p_user_type text default null,
  p_status text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  username text,
  user_type text,
  role text,
  status text,
  student_id text,
  email text,
  created_at timestamptz,
  report_count bigint,
  claim_count bigint,
  total_count bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_pattern text;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can list accounts.' using errcode = '42501';
  end if;
  if p_user_type is not null and p_user_type not in ('student', 'staff', 'teacher') then
    raise exception 'That is not a valid account type.' using errcode = '23514';
  end if;
  if p_status is not null and p_status not in ('active', 'suspended') then
    raise exception 'That is not a valid account status.' using errcode = '23514';
  end if;

  if nullif(btrim(p_search), '') is not null then
    v_pattern := '%' || replace(replace(replace(left(btrim(p_search), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  select p.id, p.username, p.user_type::text, pp.role::text, pp.status::text, pp.student_id, pp.email, p.created_at,
         (select count(*) from public.reports r where r.reporter_id = p.id),
         (select count(*) from public.claims c where c.claimant_id = p.id),
         count(*) over ()
    from public.profiles p
    join public.profile_private pp on pp.id = p.id
   where (v_pattern is null or p.username ilike v_pattern or pp.student_id ilike v_pattern or pp.email ilike v_pattern)
     and (p_user_type is null or p.user_type::text = p_user_type)
     and (p_status is null or pp.status::text = p_status)
   order by p.created_at desc, p.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ---------- Duplicate reports ----------

create function public.admin_mark_duplicate(p_report_id uuid, p_original_id uuid, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_title text;
  v_reporter uuid;
  v_note text := nullif(btrim(p_note), '');
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can handle duplicates.' using errcode = '42501';
  end if;
  if p_report_id = p_original_id then
    raise exception 'A report cannot be a duplicate of itself.' using errcode = '23514';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'The note is too long (300 characters at most).' using errcode = '23514';
  end if;
  if not exists (select 1 from public.reports r where r.id = p_original_id) then
    raise exception 'The original report was not found.' using errcode = 'P0002';
  end if;

  update public.reports
     set is_hidden = true,
         moderation_note = left('Duplicate of another report' || coalesce(': ' || v_note, ''), 500)
   where id = p_report_id
  returning title, reporter_id into v_title, v_reporter;

  if not found then
    raise exception 'Report not found.' using errcode = 'P0002';
  end if;

  perform public.write_activity_log((select auth.uid()), 'report', 'report_marked_duplicate', 'report', p_report_id,
                                    jsonb_build_object('original', p_original_id));

  insert into public.notifications (user_id, type, title, body, link)
  values (v_reporter, 'report_duplicate', 'Your report was merged as a duplicate', left(v_title, 200), '/reports/' || p_original_id);
end;
$$;

-- ---------- Error log: administrator side ----------

create function public.admin_set_error_resolution(p_id uuid, p_resolution public.error_resolution)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can update the error log.' using errcode = '42501';
  end if;

  update public.error_logs
     set resolution = p_resolution,
         resolved_at = case when p_resolution in ('resolved', 'ignored') then now() else null end
   where id = p_id;

  if not found then
    raise exception 'Error record not found.' using errcode = 'P0002';
  end if;

  perform public.write_activity_log((select auth.uid()), 'administrator', 'error_status_changed', 'error_log', p_id,
                                    jsonb_build_object('to', p_resolution));
end;
$$;

-- ---------- Error log: capture ----------
-- Called by the app and by server functions when something UNEXPECTED breaks (a software fault,
-- a server error, a failed delivery). Expected problems such as a wrong password are not logged.
-- The text is cleaned here, so even a careless caller cannot store an email address, a token or
-- a password. Repeats of the same open problem are counted instead of stored again, and a hard
-- cap stops anyone from filling the table.

create function public.log_client_error(
  p_source text,
  p_severity text,
  p_message text,
  p_code text default null,
  p_context jsonb default '{}'::jsonb
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_source text := lower(btrim(coalesce(p_source, '')));
  v_severity public.error_severity;
  v_message text;
  v_context jsonb;
  v_existing uuid;
begin
  if v_source !~ '^[a-z0-9_.-]{1,80}$' then
    v_source := 'unknown';
  end if;
  v_severity := case when p_severity in ('warning', 'error', 'critical') then p_severity::public.error_severity else 'error' end;

  v_message := coalesce(p_message, '');
  v_message := regexp_replace(v_message, '[[:cntrl:]]+', ' ', 'g');
  v_message := regexp_replace(v_message, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
  v_message := regexp_replace(v_message, 'eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.?[A-Za-z0-9_-]*', '[token]', 'g');
  v_message := regexp_replace(v_message, '(password|passwd|token|secret|api[-_ ]?key|authorization)\s*[:=]\s*\S+', '\1=[hidden]', 'gi');
  v_message := left(btrim(v_message), 500);
  if v_message = '' then
    v_message := 'Unknown error';
  end if;

  -- Hard caps: the table must not grow without limit, whoever is calling.
  if (select count(*) from public.error_logs e where e.created_at > now() - interval '1 minute') >= 30
     or (select count(*) from public.error_logs e where e.created_at > now() - interval '1 hour') >= 300 then
    return;
  end if;

  v_context := jsonb_strip_nulls(jsonb_build_object(
    'code', left(nullif(btrim(p_code), ''), 60),
    'path', left(p_context ->> 'path', 120),
    'status', left(p_context ->> 'status', 10),
    'kind', left(p_context ->> 'kind', 30),
    'signed_in', (select auth.uid()) is not null,
    'count', 1
  ));

  select e.id into v_existing
    from public.error_logs e
   where e.source = v_source and e.message = v_message
     and e.resolution in ('open', 'investigating')
     and e.created_at > now() - interval '1 hour'
   order by e.created_at desc limit 1;

  if v_existing is not null then
    update public.error_logs
       set context = jsonb_set(jsonb_set(context, '{count}', to_jsonb(coalesce((context ->> 'count')::integer, 1) + 1)),
                               '{last_seen}', to_jsonb(now()))
     where id = v_existing;
  else
    insert into public.error_logs (severity, source, message, context)
    values (v_severity, v_source, v_message, v_context);
  end if;
end;
$$;

create index error_logs_status_idx on public.error_logs (resolution, created_at desc);

revoke all on function public.admin_dashboard_stats() from public, anon, authenticated;
revoke all on function public.admin_analytics(integer) from public, anon, authenticated;
revoke all on function public.admin_list_users(text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.admin_mark_duplicate(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_set_error_resolution(uuid, public.error_resolution) from public, anon, authenticated;
revoke all on function public.log_client_error(text, text, text, text, jsonb) from public, anon, authenticated;

grant execute on function public.admin_dashboard_stats() to authenticated;
grant execute on function public.admin_analytics(integer) to authenticated;
grant execute on function public.admin_list_users(text, text, text, integer, integer) to authenticated;
grant execute on function public.admin_mark_duplicate(uuid, uuid, text) to authenticated;
grant execute on function public.admin_set_error_resolution(uuid, public.error_resolution) to authenticated;
-- Anyone (including a visitor who is not signed in) can report that the app broke. See the caps above.
grant execute on function public.log_client_error(text, text, text, text, jsonb) to anon, authenticated, service_role;

-- =====================================================================
-- 20261129000013_campus_and_handover.sql
-- =====================================================================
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

-- =====================================================================
-- 20261129000014_watchlist_and_feedback.sql
-- =====================================================================
-- Phase 8, part 2: saved reports with status notices, and feedback with an issue type.

-- ---------- Watchlist ----------
-- A person can only save a report they are allowed to see (hidden reports stay private).
drop policy watchlist_insert on public.watchlist;
create policy watchlist_insert on public.watchlist
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.is_active_user())
    and (report_id is null or exists (select 1 from public.reports r where r.id = report_id))
  );

create index watchlist_report_idx on public.watchlist (report_id) where report_id is not null;

-- Tells everyone who saved a report when its status changes. In-app only (no email), and never for hidden reports.
create function public.notify_report_watchers()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_label text;
begin
  if new.status is not distinct from old.status or new.is_hidden then
    return new;
  end if;

  v_label := case new.status::text
    when 'open' then 'open again'
    when 'claimed' then 'being claimed'
    when 'completed' then 'returned to its owner'
    else replace(new.status::text, '_', ' ')
  end;

  insert into public.notifications (user_id, type, title, body, link)
  select w.user_id, 'watched_status', 'A saved item changed',
         left(new.title, 200) || ' is now ' || v_label || '.',
         '/reports/' || new.id
    from public.watchlist w
    join public.profile_private pp on pp.id = w.user_id and pp.status = 'active'
   where w.report_id = new.id and w.user_id <> new.reporter_id;

  return new;
end;
$$;

revoke all on function public.notify_report_watchers() from public, anon, authenticated;

create trigger reports_notify_watchers
  after update of status on public.reports
  for each row execute function public.notify_report_watchers();

-- ---------- Feedback ----------
alter table public.feedback
  add column issue text check (issue is null or issue in ('slow_response', 'unclear_process', 'communication', 'item_condition', 'other'));

-- Administrators see the overall picture: how many, the average, and which problems repeat.
create function public.admin_feedback_summary()
returns jsonb
language plpgsql security definer stable
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can view feedback.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'total', (select count(*) from public.feedback),
    'average', (select round(avg(rating)::numeric, 1) from public.feedback),
    'by_rating', coalesce((
      select jsonb_object_agg(rating::text, n)
        from (select rating, count(*) as n from public.feedback group by rating) r
    ), '{}'::jsonb),
    'by_issue', coalesce((
      select jsonb_object_agg(issue, n)
        from (select issue, count(*) as n from public.feedback where issue is not null group by issue) i
    ), '{}'::jsonb)
  );
end;
$$;

revoke all on function public.admin_feedback_summary() from public, anon, authenticated;
grant execute on function public.admin_feedback_summary() to authenticated;

-- =====================================================================
-- 20261129000015_image_matching.sql
-- =====================================================================
-- Phase 8, part 3: photo and text matching.
-- The model runs on Cloudflare Workers AI (see cloudflare/embedder). The database only stores the
-- numbers it returns (a vector per report) and ranks reports by how close the vectors are.
-- Vectors are plain real[] arrays so no database extension is needed; at campus scale that is fast enough.

-- ---------- Daily limits (keeps usage inside Cloudflare's free daily allowance) ----------
insert into public.app_settings (key, value, description) values
  ('embedding_limit_per_user_per_day', '30', 'How many photo or text matches one person can request per day.'),
  ('embedding_limit_global_per_day', '2000', 'How many photo or text matches everyone together can request per day. Lower it if the Cloudflare free allowance runs out.')
on conflict (key) do nothing;

create table public.embedding_usage (
  day date not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  n integer not null default 0,
  primary key (day, user_id)
);
alter table public.embedding_usage enable row level security;
revoke all on public.embedding_usage from anon, authenticated;

-- ---------- Stored vectors ----------
create table public.item_embeddings (
  report_id uuid primary key references public.reports (id) on delete cascade,
  embedding real[] not null check (array_length(embedding, 1) = 768),
  source text not null check (source in ('image', 'text')),
  model text not null check (char_length(model) between 1 and 80),
  updated_at timestamptz not null default now()
);
alter table public.item_embeddings enable row level security;
revoke all on public.item_embeddings from anon, authenticated;

-- Used by the Worker before it spends any Cloudflare allowance. Also proves who is calling.
create function public.consume_embedding_quota()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_day date := (now() at time zone 'utc')::date;
  v_user_limit integer;
  v_global_limit integer;
  v_used integer;
  v_global integer;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Your account cannot do this right now.' using errcode = '42501';
  end if;

  select coalesce((select value::integer from public.app_settings where key = 'embedding_limit_per_user_per_day'), 30) into v_user_limit;
  select coalesce((select value::integer from public.app_settings where key = 'embedding_limit_global_per_day'), 2000) into v_global_limit;
  if public.is_admin() then v_user_limit := v_user_limit * 5; end if;

  select coalesce(sum(n), 0) into v_global from public.embedding_usage where day = v_day;
  if v_global >= v_global_limit then
    raise exception 'Photo matching is busy for today. Please try again tomorrow.' using errcode = '53400';
  end if;

  insert into public.embedding_usage (day, user_id, n) values (v_day, v_uid, 0) on conflict do nothing;
  select n into v_used from public.embedding_usage where day = v_day and user_id = v_uid for update;
  if v_used >= v_user_limit then
    raise exception 'You have used all of today''s photo matches. Please try again tomorrow.' using errcode = '53400';
  end if;

  update public.embedding_usage set n = n + 1 where day = v_day and user_id = v_uid;
end;
$$;

-- Turns any vector into length 1, so closeness is a simple dot product.
create function public.normalize_embedding(p_embedding real[])
returns real[]
language plpgsql immutable
set search_path = ''
as $$
declare
  v_norm double precision;
begin
  if p_embedding is null or array_length(p_embedding, 1) is distinct from 768 then
    raise exception 'The match data has the wrong size.' using errcode = '22023';
  end if;
  select sqrt(sum(v::double precision * v::double precision)) into v_norm from unnest(p_embedding) as t(v);
  if v_norm is null or v_norm = 0 or v_norm = 'Infinity'::double precision or v_norm <> v_norm then
    raise exception 'The match data is not valid.' using errcode = '22023';
  end if;
  return array(select (v / v_norm)::real from unnest(p_embedding) as t(v));
end;
$$;

-- The owner (or an administrator) stores the vector for one report.
create function public.set_report_embedding(p_report_id uuid, p_embedding real[], p_source text, p_model text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Your account cannot do this right now.' using errcode = '42501';
  end if;
  if p_source not in ('image', 'text') then
    raise exception 'The match data is not valid.' using errcode = '22023';
  end if;

  select reporter_id into v_owner from public.reports where id = p_report_id;
  if not found or (v_owner <> v_uid and not public.is_admin()) then
    raise exception 'Report not found.' using errcode = 'P0002';
  end if;

  insert into public.item_embeddings (report_id, embedding, source, model)
  values (p_report_id, public.normalize_embedding(p_embedding), p_source, left(p_model, 80))
  on conflict (report_id) do update
    set embedding = excluded.embedding, source = excluded.source, model = excluded.model, updated_at = now();
end;
$$;

-- Closest opposite-type open reports for one of the caller's own reports.
create function public.find_similar_reports(p_report_id uuid, p_limit integer default 8)
returns table (report_id uuid, similarity real, same_category boolean)
language plpgsql security definer stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_me record;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Your account cannot do this right now.' using errcode = '42501';
  end if;

  select r.id, r.type, r.reporter_id, r.category_id, e.embedding
    into v_me
    from public.reports r left join public.item_embeddings e on e.report_id = r.id
   where r.id = p_report_id;
  if not found or (v_me.reporter_id <> v_uid and not public.is_admin()) then
    raise exception 'Report not found.' using errcode = 'P0002';
  end if;
  if v_me.embedding is null then
    return;
  end if;

  return query
    select ranked.id, ranked.sim, ranked.same_cat
      from (
        select c.id,
               (select sum(a * b) from unnest(v_me.embedding, ce.embedding) as t(a, b))::real as sim,
               c.category_id = v_me.category_id as same_cat
          from public.reports c
          join public.item_embeddings ce on ce.report_id = c.id
         where c.type <> v_me.type
           and c.status = 'open'
           and not c.is_hidden
           and c.reporter_id <> v_me.reporter_id
      ) ranked
     order by ranked.sim + case when ranked.same_cat then 0.03 else 0 end desc
     limit least(greatest(coalesce(p_limit, 8), 1), 20);
end;
$$;

-- "Search by photo": the person's own photo (turned into a vector by the Worker) against open reports.
create function public.match_by_embedding(p_embedding real[], p_type public.report_type default null, p_limit integer default 12)
returns table (report_id uuid, similarity real)
language plpgsql security definer stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_q real[];
begin
  if (select auth.uid()) is null or not public.is_active_user() then
    raise exception 'Your account cannot do this right now.' using errcode = '42501';
  end if;
  v_q := public.normalize_embedding(p_embedding);

  return query
    select ranked.id, ranked.sim
      from (
        select c.id, (select sum(a * b) from unnest(v_q, ce.embedding) as t(a, b))::real as sim
          from public.reports c
          join public.item_embeddings ce on ce.report_id = c.id
         where c.status = 'open'
           and not c.is_hidden
           and (p_type is null or c.type = p_type)
      ) ranked
     order by ranked.sim desc
     limit least(greatest(coalesce(p_limit, 12), 1), 24);
end;
$$;

revoke all on function public.consume_embedding_quota() from public, anon, authenticated;
revoke all on function public.normalize_embedding(real[]) from public, anon, authenticated;
revoke all on function public.set_report_embedding(uuid, real[], text, text) from public, anon, authenticated;
revoke all on function public.find_similar_reports(uuid, integer) from public, anon, authenticated;
revoke all on function public.match_by_embedding(real[], public.report_type, integer) from public, anon, authenticated;
grant execute on function public.consume_embedding_quota() to authenticated;
grant execute on function public.set_report_embedding(uuid, real[], text, text) to authenticated;
grant execute on function public.find_similar_reports(uuid, integer) to authenticated;
grant execute on function public.match_by_embedding(real[], public.report_type, integer) to authenticated;

-- =====================================================================
-- 20261130000016_fk_indexes.sql
-- =====================================================================
-- Phase 9: indexes for foreign keys the Supabase performance advisor flagged.
-- Safe to run more than once. No data or access rules change.
create index if not exists activity_logs_actor_idx on public.activity_logs (actor_id);
create index if not exists claim_events_actor_idx on public.claim_events (actor_id);
create index if not exists claim_evidence_uploaded_by_idx on public.claim_evidence (uploaded_by);
create index if not exists claims_handover_confirmed_by_idx on public.claims (handover_confirmed_by);
create index if not exists claims_reviewer_idx on public.claims (reviewer_id);
create index if not exists community_messages_author_idx on public.community_messages (author_id);
create index if not exists community_messages_removed_by_idx on public.community_messages (removed_by);
create index if not exists conversations_report_idx on public.conversations (report_id);
create index if not exists embedding_usage_user_idx on public.embedding_usage (user_id);
create index if not exists feedback_user_idx on public.feedback (user_id);
create index if not exists item_images_uploaded_by_idx on public.item_images (uploaded_by);
create index if not exists message_requests_report_idx on public.message_requests (report_id);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists profiles_avatar_idx on public.profiles (avatar_id);
create index if not exists reports_campus_location_idx on public.reports (campus_location);
create index if not exists watchlist_category_idx on public.watchlist (category_id);

-- =====================================================================
-- 20261130000017_onboarding.sql
-- =====================================================================
-- CUAgain polish: remembers whether a person has finished (or skipped) the welcome tutorial.
--
-- The flag lives on the public profile row so it follows the account to every device.
-- A person may switch it on for themselves, using the same "update your own profile" rule as
-- username and avatar. It can never be switched back off from the browser, so the tutorial does
-- not return after someone has seen or skipped it.

alter table public.profiles
  add column onboarding_completed boolean not null default false;

-- Only this extra column is opened up. user_type and id stay locked, as before.
grant update (onboarding_completed) on public.profiles to authenticated;

create or replace function public.keep_onboarding_completed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.onboarding_completed and not new.onboarding_completed then
    new.onboarding_completed := true;
  end if;
  return new;
end;
$$;

create trigger profiles_keep_onboarding_completed
  before update on public.profiles
  for each row execute function public.keep_onboarding_completed();

-- Trigger functions are never meant to be called from the API.
revoke all on function public.keep_onboarding_completed() from public, anon, authenticated;

-- =====================================================================
-- 20261201000018_message_moderation.sql
-- =====================================================================
-- Phase 11 (polish): delete messages for everyone, and a fuller review flow for reported messages.
--
--   * A person can delete THEIR OWN community or private message for everyone. The text is replaced
--     by a fixed notice in the database, so nobody (including other participants) can read it again.
--     This is done by a function that checks the sender on the server; there is still no UPDATE
--     permission on the message tables, so the browser cannot change a message any other way.
--   * Reports get two more steps ("in review" and "resolved") and administrators can remove the
--     reported message from the review screen. A copy of the text taken when it was reported
--     (abuse_reports.snapshot) is kept as evidence even after the message is deleted.

alter table public.community_messages
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.profiles (id) on delete set null;

alter table public.messages
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.profiles (id) on delete set null;

create index community_messages_deleted_by_idx on public.community_messages (deleted_by);
create index messages_deleted_by_idx on public.messages (deleted_by);

alter table public.abuse_reports drop constraint abuse_reports_status_check;
alter table public.abuse_reports
  add constraint abuse_reports_status_check
  check (status in ('open', 'in_review', 'dismissed', 'resolved', 'actioned'));

-- ---------- Delete for everyone ----------

create function public.delete_my_message(p_kind text, p_message_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_sender uuid;
  v_deleted timestamptz;
  v_notice constant text := 'This message was deleted.';
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  if p_kind = 'community_message' then
    select m.author_id, m.deleted_at into v_sender, v_deleted
      from public.community_messages m where m.id = p_message_id and not m.is_removed;
  elsif p_kind = 'private_message' then
    select m.sender_id, m.deleted_at into v_sender, v_deleted
      from public.messages m
     where m.id = p_message_id and public.is_conversation_member(m.conversation_id);
  else
    raise exception 'That cannot be deleted.' using errcode = '23514';
  end if;

  if v_sender is null then
    raise exception 'Message not found.' using errcode = 'P0002';
  end if;
  if v_sender <> v_uid then
    raise exception 'You can only delete your own messages.' using errcode = '42501';
  end if;
  if v_deleted is not null then
    raise exception 'This message was already deleted.' using errcode = '23514';
  end if;

  if p_kind = 'community_message' then
    update public.community_messages
       set body = v_notice, deleted_at = now(), deleted_by = v_uid
     where id = p_message_id;
  else
    update public.messages
       set body = v_notice, deleted_at = now(), deleted_by = v_uid
     where id = p_message_id;
  end if;

  perform public.write_activity_log(v_uid, 'communication', 'message_deleted_by_sender', p_kind, p_message_id, '{}'::jsonb);
end;
$$;

revoke all on function public.delete_my_message(text, uuid) from public, anon, authenticated;
grant execute on function public.delete_my_message(text, uuid) to authenticated;

-- ---------- Reporting: already-deleted messages cannot be reported; link goes to the new page ----------

create or replace function public.report_abuse(
  p_kind text,
  p_target_id uuid,
  p_reason text,
  p_details text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target_user uuid;
  v_snapshot text;
  v_id uuid;
  v_admin record;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Your account cannot do this.' using errcode = '42501';
  end if;

  if p_kind = 'community_message' then
    select m.author_id, m.body into v_target_user, v_snapshot
      from public.community_messages m
     where m.id = p_target_id and not m.is_removed and m.deleted_at is null;
  elsif p_kind = 'private_message' then
    select m.sender_id, m.body into v_target_user, v_snapshot
      from public.messages m
     where m.id = p_target_id and m.deleted_at is null and public.is_conversation_member(m.conversation_id);
  elsif p_kind = 'user' then
    select p.id into v_target_user from public.profiles p where p.id = p_target_id;
  else
    raise exception 'That cannot be reported.' using errcode = '23514';
  end if;

  if v_target_user is null then
    raise exception 'Nothing to report was found.' using errcode = 'P0002';
  end if;
  if v_target_user = v_uid then
    raise exception 'You cannot report yourself.' using errcode = '23514';
  end if;

  begin
    insert into public.abuse_reports (reporter_id, kind, target_id, target_user_id, reason, details, snapshot)
    values (v_uid, p_kind, p_target_id, v_target_user, p_reason, nullif(btrim(p_details), ''), v_snapshot)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already reported this.' using errcode = '23514';
  end;

  perform public.write_activity_log(v_uid, 'communication', 'abuse_reported', 'abuse_report', v_id,
                                    jsonb_build_object('kind', p_kind, 'reason', p_reason));

  for v_admin in
    select p.id from public.profile_private p
     where p.role in ('admin', 'super_admin') and p.status = 'active' and p.id <> v_uid
  loop
    insert into public.notifications (user_id, type, title, body, link)
    values (v_admin.id, 'abuse_report', 'New abuse report', 'Someone reported a ' || replace(p_kind, '_', ' ') || '.', '/admin/reported-messages');
  end loop;

  return v_id;
end;
$$;

-- ---------- Administrators: list reports with the facts needed to investigate ----------

create function public.admin_list_abuse_reports(p_scope text, p_handled boolean)
returns table (
  id uuid,
  kind text,
  reason text,
  details text,
  snapshot text,
  status text,
  handled_note text,
  handled_at timestamptz,
  created_at timestamptz,
  reporter_id uuid,
  reporter_username text,
  target_user_id uuid,
  target_username text,
  target_email text,
  target_account_status text,
  target_report_count integer,
  message_state text,
  message_sent_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_admin() then
    raise exception 'Only an administrator can see reports.' using errcode = '42501';
  end if;
  if p_scope not in ('messages', 'people') then
    raise exception 'Unknown list.' using errcode = '23514';
  end if;

  return query
  select
    r.id, r.kind, r.reason, r.details, r.snapshot, r.status, r.handled_note, r.handled_at, r.created_at,
    r.reporter_id, rp.username,
    r.target_user_id, tp.username, tpp.email, tpp.status::text,
    (select count(*)::integer from public.abuse_reports x where x.target_user_id = r.target_user_id),
    case r.kind
      when 'community_message' then
        coalesce((select case when cm.is_removed then 'removed_by_admin'
                              when cm.deleted_at is not null then 'deleted_by_sender'
                              else 'visible' end
                    from public.community_messages cm where cm.id = r.target_id), 'missing')
      when 'private_message' then
        coalesce((select case when pm.deleted_at is not null and pm.deleted_by = pm.sender_id then 'deleted_by_sender'
                              when pm.deleted_at is not null then 'removed_by_admin'
                              else 'visible' end
                    from public.messages pm where pm.id = r.target_id), 'missing')
      else null
    end,
    case r.kind
      when 'community_message' then (select cm.created_at from public.community_messages cm where cm.id = r.target_id)
      when 'private_message' then (select pm.created_at from public.messages pm where pm.id = r.target_id)
      else null
    end
  from public.abuse_reports r
  join public.profiles rp on rp.id = r.reporter_id
  join public.profiles tp on tp.id = r.target_user_id
  join public.profile_private tpp on tpp.id = r.target_user_id
  where (case when p_scope = 'messages' then r.kind in ('community_message', 'private_message') else r.kind = 'user' end)
    and (case when p_handled then r.status in ('dismissed', 'resolved', 'actioned')
              else r.status in ('open', 'in_review') end)
  order by r.created_at desc
  limit 200;
end;
$$;

-- ---------- Administrators: move a report forward, and remove the message if needed ----------

create function public.admin_review_abuse_report(p_report_id uuid, p_action text, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_note text := nullif(btrim(p_note), '');
  v_report public.abuse_reports%rowtype;
  v_new text;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Only an administrator can handle reports.' using errcode = '42501';
  end if;
  if p_action not in ('start_review', 'dismiss', 'resolve', 'remove_message') then
    raise exception 'That is not a valid action.' using errcode = '23514';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'The note is too long (500 characters at most).' using errcode = '23514';
  end if;

  select * into v_report from public.abuse_reports where id = p_report_id for update;
  if not found or v_report.status not in ('open', 'in_review') then
    raise exception 'This report was not found or has already been handled.' using errcode = 'P0002';
  end if;
  if p_action = 'start_review' and v_report.status <> 'open' then
    raise exception 'This report is already being reviewed.' using errcode = '23514';
  end if;

  if p_action = 'start_review' then
    update public.abuse_reports set status = 'in_review', handled_by = v_uid where id = p_report_id;
    v_new := 'in_review';
  else
    if p_action = 'remove_message' then
      if v_report.kind = 'community_message' then
        update public.community_messages
           set is_removed = true, removed_by = v_uid
         where id = v_report.target_id and not is_removed;
      elsif v_report.kind = 'private_message' then
        update public.messages
           set body = 'This message was removed by an administrator.', deleted_at = coalesce(deleted_at, now()), deleted_by = v_uid
         where id = v_report.target_id and (deleted_at is null or deleted_by = sender_id);
      else
        raise exception 'Only a message can be removed.' using errcode = '23514';
      end if;
      v_new := 'actioned';
    elsif p_action = 'dismiss' then
      v_new := 'dismissed';
    else
      v_new := 'resolved';
    end if;

    update public.abuse_reports
       set status = v_new, handled_by = v_uid, handled_note = v_note, handled_at = now()
     where id = p_report_id;
  end if;

  perform public.write_activity_log(v_uid, 'communication', 'abuse_report_' || v_new, 'abuse_report', p_report_id,
                                    jsonb_build_object('action', p_action));
end;
$$;

revoke all on function public.admin_list_abuse_reports(text, boolean) from public, anon, authenticated;
revoke all on function public.admin_review_abuse_report(uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_list_abuse_reports(text, boolean) to authenticated;
grant execute on function public.admin_review_abuse_report(uuid, text, text) to authenticated;

-- =====================================================================
-- 20261201000019_chat_filter.sql
-- =====================================================================
-- Chat message filter (polish 6): one editable list of prohibited words, enforced inside the database.
--
-- Messages are checked by triggers BEFORE they are stored, so a message that fails is never saved and
-- never reaches another person, whatever the app or a hand-made request does.
-- The list comes from the school's word-list PDF. Developers and administrators change it with plain SQL
-- (see docs/ADMIN_GUIDE.md): add a row, or set enabled = false to switch a word off.

create table public.blocked_words (
  id bigint generated always as identity primary key,
  word text not null check (char_length(btrim(word)) between 1 and 60),
  language text not null default 'Mixed',
  category text not null default 'general',
  enabled boolean not null default true,
  -- Worked out by a trigger: the word in its "simple" form, so spelling tricks cannot hide it.
  norm text not null default '',
  norm_alt text not null default '',
  norm_collapsed text not null default '',
  norm_alt_collapsed text not null default '',
  created_at timestamptz not null default now()
);

create unique index blocked_words_word_idx on public.blocked_words (lower(btrim(word)));

alter table public.blocked_words enable row level security;
revoke all on public.blocked_words from anon, authenticated;
-- Only administrators can see or change the list. Students never receive it.
grant select, insert, update, delete on public.blocked_words to authenticated;

create policy blocked_words_admin_all on public.blocked_words
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------- Making text "simple" ----------
-- Lower case, common look-alike characters turned into letters (0 o, 3 e, 4 a, 5 s, @ a, $ s, + t, 7 t, and ! i when it sits inside a word),
-- masking and apostrophes removed, punctuation turned into spaces, and runs of single letters
-- ("f u c k", "f.u.c.k") joined back into one word. The digit 1 can mean "i" or "l", so it is tried both ways.
create function public.normalize_chat_text(p_text text, p_one_as text)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  t text := lower(coalesce(p_text, ''));
  parts text[];
  piece text;
  result text[] := '{}';
  run text := '';
  run_len integer := 0;
begin
  t := regexp_replace(t, '(?<=[a-z])!(?=[a-z])', 'i', 'g');
  t := translate(t, '0345@$+7', 'oeasastt');
  t := replace(t, '1', p_one_as);
  t := regexp_replace(t, '[*''’`]', '', 'g');
  t := regexp_replace(t, '[^[:alnum:]]+', ' ', 'g');
  parts := regexp_split_to_array(btrim(t), '\s+');

  foreach piece in array parts loop
    if char_length(piece) = 1 then
      run := run || piece;
      run_len := run_len + 1;
    else
      if run_len >= 3 then
        result := result || run;
      elsif run_len > 0 then
        result := result || regexp_split_to_array(run, '');
      end if;
      run := '';
      run_len := 0;
      if piece <> '' then
        result := result || piece;
      end if;
    end if;
  end loop;
  if run_len >= 3 then
    result := result || run;
  elsif run_len > 0 then
    result := result || regexp_split_to_array(run, '');
  end if;

  return array_to_string(result, ' ');
end;
$$;

-- "fuuuck" and "fuck" become the same thing.
create function public.collapse_repeats(p_text text)
returns text
language sql immutable
set search_path = ''
as $$ select regexp_replace(p_text, '(.)\1+', '\1', 'g') $$;

create function public.blocked_words_prepare()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.word := btrim(new.word);
  new.norm := public.normalize_chat_text(new.word, 'i');
  new.norm_alt := public.normalize_chat_text(new.word, 'l');
  new.norm_collapsed := public.collapse_repeats(new.norm);
  new.norm_alt_collapsed := public.collapse_repeats(new.norm_alt);
  if new.norm = '' then
    raise exception 'That word has no letters or numbers.' using errcode = '23514';
  end if;
  -- Masked spellings of a three-letter word can shrink to one or two letters, which are ordinary words.
  -- Anything under 3 characters is therefore kept in the list but switched off.
  if char_length(new.norm) < 3 or char_length(new.norm_alt) < 3 then
    new.enabled := false;
  end if;
  return new;
end;
$$;

create trigger blocked_words_prepare
  before insert or update of word on public.blocked_words
  for each row execute function public.blocked_words_prepare();

revoke all on function public.normalize_chat_text(text, text) from public, anon, authenticated;
revoke all on function public.collapse_repeats(text) from public, anon, authenticated;
revoke all on function public.blocked_words_prepare() from public, anon, authenticated;

-- ---------- The check ----------
-- A message is refused when, after being made simple, it contains a listed word as a whole word
-- (so "class" or "pass" are never mistaken for a short word), when a longer listed word is stretched
-- ("fuuuuck"), or when a long listed word (7+ letters) is joined to other text ("putanginamo").
create function public.chat_text_is_clean(p_text text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_variant text;
  n text;
  nc text;
begin
  foreach v_variant in array array['i', 'l'] loop
    n := public.normalize_chat_text(p_text, v_variant);
    nc := public.collapse_repeats(n);
    if n = '' then
      continue;
    end if;

    if exists (
      select 1
      from public.blocked_words w
      where w.enabled
        and (
          case when v_variant = 'i' then
            position(' ' || w.norm || ' ' in ' ' || n || ' ') > 0
            or (char_length(w.norm_collapsed) >= 4 and position(' ' || w.norm_collapsed || ' ' in ' ' || nc || ' ') > 0)
            or (char_length(w.norm) >= 7 and position(' ' in w.norm) = 0
                and (position(w.norm in n) > 0 or position(w.norm_collapsed in nc) > 0))
          else
            position(' ' || w.norm_alt || ' ' in ' ' || n || ' ') > 0
            or (char_length(w.norm_alt_collapsed) >= 4 and position(' ' || w.norm_alt_collapsed || ' ' in ' ' || nc || ' ') > 0)
            or (char_length(w.norm_alt) >= 7 and position(' ' in w.norm_alt) = 0
                and (position(w.norm_alt in n) > 0 or position(w.norm_alt_collapsed in nc) > 0))
          end
        )
    ) then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

revoke all on function public.chat_text_is_clean(text) from public, anon, authenticated;

create function public.enforce_clean_message()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.chat_text_is_clean(new.body) then
    raise exception 'Your message contains inappropriate language. Please revise your message before sending.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create function public.enforce_clean_request()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.chat_text_is_clean(new.intro_message) then
    raise exception 'Your message contains inappropriate language. Please revise your message before sending.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_clean_message() from public, anon, authenticated;
revoke all on function public.enforce_clean_request() from public, anon, authenticated;

-- Triggers run in name order. "messages_guard" and friends run first, then these.
create trigger messages_zfilter
  before insert on public.messages
  for each row execute function public.enforce_clean_message();

create trigger community_messages_zfilter
  before insert on public.community_messages
  for each row execute function public.enforce_clean_message();

create trigger message_requests_zfilter
  before insert on public.message_requests
  for each row execute function public.enforce_clean_request();

-- ---------- The starting list (from the school PDF) ----------
-- Switched off on purpose because they are ordinary words in a school lost-and-found chat:
-- "animal" (stuffed animal), "trash", "hoe" (garden hoe), "cum" (cum laude), "P.I." and "p*ta" (PTA).
-- Switch any of them on with: update public.blocked_words set enabled = true where lower(word) = 'trash';
insert into public.blocked_words (word, language, category, enabled) values
  ('fck', 'Mixed', 'variants', true),
  ('f*ck', 'Mixed', 'variants', true),
  ('fvck', 'Mixed', 'variants', true),
  ('fuk', 'Mixed', 'variants', true),
  ('fukk', 'Mixed', 'variants', true),
  ('fucc', 'Mixed', 'variants', true),
  ('phuck', 'Mixed', 'variants', true),
  ('f u c k', 'Mixed', 'variants', true),
  ('f.u.c.k', 'Mixed', 'variants', true),
  ('fuuuck', 'Mixed', 'variants', true),
  ('fcking', 'Mixed', 'variants', true),
  ('fxck', 'Mixed', 'variants', true),
  ('sh1t', 'Mixed', 'variants', true),
  ('sh*t', 'Mixed', 'variants', true),
  ('shyt', 'Mixed', 'variants', true),
  ('sht', 'Mixed', 'variants', true),
  ('shiit', 'Mixed', 'variants', true),
  ('shiiiit', 'Mixed', 'variants', true),
  ('b1tch', 'Mixed', 'variants', true),
  ('b*tch', 'Mixed', 'variants', true),
  ('btch', 'Mixed', 'variants', true),
  ('biatch', 'Mixed', 'variants', true),
  ('b!tch', 'Mixed', 'variants', true),
  ('a$$', 'Mixed', 'variants', true),
  ('a**', 'Mixed', 'variants', true),
  ('assh0le', 'Mixed', 'variants', true),
  ('a55hole', 'Mixed', 'variants', true),
  ('azzhole', 'Mixed', 'variants', true),
  ('d1ck', 'Mixed', 'variants', true),
  ('d*ck', 'Mixed', 'variants', true),
  ('dik', 'Mixed', 'variants', true),
  ('diick', 'Mixed', 'variants', true),
  ('d!ck', 'Mixed', 'variants', true),
  ('pu$$y', 'Mixed', 'variants', true),
  ('p*ssy', 'Mixed', 'variants', true),
  ('pussi', 'Mixed', 'variants', true),
  ('puzzy', 'Mixed', 'variants', true),
  ('c*nt', 'Mixed', 'variants', true),
  ('k*nt', 'Mixed', 'variants', true),
  ('cnt', 'Mixed', 'variants', true),
  ('bast4rd', 'Mixed', 'variants', true),
  ('b*stard', 'Mixed', 'variants', true),
  ('bstrd', 'Mixed', 'variants', true),
  ('dumb4ss', 'Mixed', 'variants', true),
  ('dumb@ss', 'Mixed', 'variants', true),
  ('dipsh1t', 'Mixed', 'variants', true),
  ('m0therfucker', 'Mixed', 'variants', true),
  ('motherf*cker', 'Mixed', 'variants', true),
  ('mf', 'Mixed', 'variants', true),
  ('p*tangina', 'Mixed', 'variants', true),
  ('put4ngina', 'Mixed', 'variants', true),
  ('putang1na', 'Mixed', 'variants', true),
  ('putangin4', 'Mixed', 'variants', true),
  ('putanginang', 'Mixed', 'variants', true),
  ('p0tangina', 'Mixed', 'variants', true),
  ('tangina', 'Mixed', 'variants', true),
  ('tang1na', 'Mixed', 'variants', true),
  ('t4ngina', 'Mixed', 'variants', true),
  ('tangin4', 'Mixed', 'variants', true),
  ('tngina', 'Mixed', 'variants', true),
  ('tngn', 'Mixed', 'variants', true),
  ('p*ta', 'Mixed', 'variants', false),
  ('put4', 'Mixed', 'variants', true),
  ('poota', 'Mixed', 'variants', true),
  ('phuta', 'Mixed', 'variants', true),
  ('puny3ta', 'Mixed', 'variants', true),
  ('pakshet', 'Mixed', 'variants', true),
  ('paksh1t', 'Mixed', 'variants', true),
  ('g4go', 'Mixed', 'variants', true),
  ('gag0', 'Mixed', 'variants', true),
  ('g@g0', 'Mixed', 'variants', true),
  ('gagooo', 'Mixed', 'variants', true),
  ('b0bo', 'Mixed', 'variants', true),
  ('bub0', 'Mixed', 'variants', true),
  ('b0b0', 'Mixed', 'variants', true),
  ('ul0l', 'Mixed', 'variants', true),
  ('u1ol', 'Mixed', 'variants', true),
  ('t4nga', 'Mixed', 'variants', true),
  ('k*p*l', 'Mixed', 'variants', true),
  ('kup4l', 'Mixed', 'variants', true),
  ('kupal', 'Mixed', 'variants', true),
  ('y4wa', 'Mixed', 'variants', true),
  ('yaw4', 'Mixed', 'variants', true),
  ('yaww4', 'Mixed', 'variants', true),
  ('y@wa', 'Mixed', 'variants', true),
  ('yawaaa', 'Mixed', 'variants', true),
  ('p1ste', 'Mixed', 'variants', true),
  ('p*ste', 'Mixed', 'variants', true),
  ('pist3', 'Mixed', 'variants', true),
  ('yati', 'Mixed', 'variants', true),
  ('y4ti', 'Mixed', 'variants', true),
  ('yat1', 'Mixed', 'variants', true),
  ('giatay', 'Mixed', 'variants', true),
  ('g1atay', 'Mixed', 'variants', true),
  ('g!atay', 'Mixed', 'variants', true),
  ('bu4ng', 'Mixed', 'variants', true),
  ('buanggg', 'Mixed', 'variants', true),
  ('b0ang', 'Mixed', 'variants', true),
  ('b0go', 'Mixed', 'variants', true),
  ('bog0', 'Mixed', 'variants', true),
  ('b0g0', 'Mixed', 'variants', true),
  ('bil4t', 'Mixed', 'variants', true),
  ('b!lat', 'Mixed', 'variants', true),
  ('bilaat', 'Mixed', 'variants', true),
  ('bur4t', 'Mixed', 'variants', true),
  ('b*rat', 'Mixed', 'variants', true),
  ('buratt', 'Mixed', 'variants', true),
  ('kant0t', 'Mixed', 'variants', true),
  ('k*ntot', 'Mixed', 'variants', true),
  ('kantott', 'Mixed', 'variants', true),
  ('jak0l', 'Mixed', 'variants', true),
  ('j4kol', 'Mixed', 'variants', true),
  ('jakoll', 'Mixed', 'variants', true),
  ('t1te', 'Mixed', 'variants', true),
  ('t*te', 'Mixed', 'variants', true),
  ('titi', 'Mixed', 'variants', true),
  ('p3kpek', 'Mixed', 'variants', true),
  ('pekp3k', 'Mixed', 'variants', true),
  ('p3kp3k', 'Mixed', 'variants', true),
  ('puk3', 'Mixed', 'variants', true),
  ('p*ke', 'Mixed', 'variants', true),
  ('pukii', 'Mixed', 'variants', true),
  ('tam0d', 'Mixed', 'variants', true),
  ('t4mod', 'Mixed', 'variants', true),
  ('t@mod', 'Mixed', 'variants', true),
  ('Putangina', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Puta', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Putang ina', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Punyeta', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Pakshit', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Gago', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Gaga', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Tanga', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Bobo', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Ulol', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Tarantado', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Leche', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Letcheng', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Hayop', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Hayop ka', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Inutil', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Bwisit', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Buwisit', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Kup*l', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Hinayupak', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Hudas', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Demonyo', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Kingina', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Tang ina', 'Tagalog', 'common_curse_words_and_insults', true),
  ('T-ngina', 'Tagalog', 'common_curse_words_and_insults', true),
  ('P.I.', 'Tagalog', 'common_curse_words_and_insults', false),
  ('Yawa', 'Tagalog', 'common_curse_words_and_insults', true),
  ('Tite', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Burat', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Betlog', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Puke', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Pekpek', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Kiki', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Puki', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Bayag', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Tamod', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Libog', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Kantot', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Jakol', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Jakulan', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Utin', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Pwet', 'Tagalog', 'sexual_and_vulgar_terms', true),
  ('Bobo mo', 'Tagalog', 'insulting_expressions', true),
  ('Gago ka', 'Tagalog', 'insulting_expressions', true),
  ('Tanga mo', 'Tagalog', 'insulting_expressions', true),
  ('Ulol ka', 'Tagalog', 'insulting_expressions', true),
  ('Puta ka', 'Tagalog', 'insulting_expressions', true),
  ('Wala kang utak', 'Tagalog', 'insulting_expressions', true),
  ('Walang kwenta', 'Tagalog', 'insulting_expressions', true),
  ('Anak ng puta', 'Tagalog', 'insulting_expressions', true),
  ('Anak ka ng puta', 'Tagalog', 'insulting_expressions', true),
  ('Putang ina mo', 'Tagalog', 'insulting_expressions', true),
  ('Tangina mo', 'Tagalog', 'insulting_expressions', true),
  ('Yatwa', 'Bisaya', 'common_curse_words', true),
  ('Pisti', 'Bisaya', 'common_curse_words', true),
  ('Piste', 'Bisaya', 'common_curse_words', true),
  ('Animal', 'Bisaya', 'common_curse_words', false),
  ('Animal ka', 'Bisaya', 'common_curse_words', true),
  ('Buang', 'Bisaya', 'common_curse_words', true),
  ('Buangon', 'Bisaya', 'common_curse_words', true),
  ('Bogo', 'Bisaya', 'common_curse_words', true),
  ('Bogo ka', 'Bisaya', 'common_curse_words', true),
  ('Bogoha', 'Bisaya', 'common_curse_words', true),
  ('Paksit', 'Bisaya', 'common_curse_words', true),
  ('Piste ka', 'Bisaya', 'common_curse_words', true),
  ('Atay', 'Bisaya', 'common_curse_words', true),
  ('Linti', 'Bisaya', 'common_curse_words', true),
  ('Lintian', 'Bisaya', 'common_curse_words', true),
  ('Gunggong', 'Bisaya', 'common_curse_words', true),
  ('Bwesit', 'Bisaya', 'common_curse_words', true),
  ('Hanggaw', 'Bisaya', 'common_curse_words', true),
  ('Hanggawa', 'Bisaya', 'common_curse_words', true),
  ('Bilat', 'Bisaya', 'common_curse_words', true),
  ('Bilata', 'Bisaya', 'common_curse_words', true),
  ('Kabuang', 'Bisaya', 'common_curse_words', true),
  ('Otin', 'Bisaya', 'sexual_and_vulgar_terms', true),
  ('Bayg', 'Bisaya', 'sexual_and_vulgar_terms', true),
  ('Kiay', 'Bisaya', 'sexual_and_vulgar_terms', true),
  ('Uwak', 'Bisaya', 'sexual_and_vulgar_terms', true),
  ('Yawa ka', 'Bisaya', 'insulting_expressions', true),
  ('Buang ka', 'Bisaya', 'insulting_expressions', true),
  ('Pisti ka', 'Bisaya', 'insulting_expressions', true),
  ('Giatay ka', 'Bisaya', 'insulting_expressions', true),
  ('Hanggaw ka', 'Bisaya', 'insulting_expressions', true),
  ('Way ayo', 'Bisaya', 'insulting_expressions', true),
  ('Walay ayo', 'Bisaya', 'insulting_expressions', true),
  ('Wala kay utok', 'Bisaya', 'insulting_expressions', true),
  ('Wa kay pulos', 'Bisaya', 'insulting_expressions', true),
  ('Fuck', 'English', 'common_swear_words', true),
  ('Fucker', 'English', 'common_swear_words', true),
  ('Fucking', 'English', 'common_swear_words', true),
  ('Motherfucker', 'English', 'common_swear_words', true),
  ('Motherfuckers', 'English', 'common_swear_words', true),
  ('Shit', 'English', 'common_swear_words', true),
  ('Bullshit', 'English', 'common_swear_words', true),
  ('Shitty', 'English', 'common_swear_words', true),
  ('Bitch', 'English', 'common_swear_words', true),
  ('Bitches', 'English', 'common_swear_words', true),
  ('Bastard', 'English', 'common_swear_words', true),
  ('Asshole', 'English', 'common_swear_words', true),
  ('Ass', 'English', 'common_swear_words', true),
  ('Damn', 'English', 'common_swear_words', true),
  ('Dammit', 'English', 'common_swear_words', true),
  ('Hell', 'English', 'common_swear_words', true),
  ('Crap', 'English', 'common_swear_words', true),
  ('Dick', 'English', 'common_swear_words', true),
  ('Dickhead', 'English', 'common_swear_words', true),
  ('Pussy', 'English', 'common_swear_words', true),
  ('Cunt', 'English', 'common_swear_words', true),
  ('Cock', 'English', 'common_swear_words', true),
  ('Prick', 'English', 'common_swear_words', true),
  ('Slut', 'English', 'common_swear_words', true),
  ('Whore', 'English', 'common_swear_words', true),
  ('Hoe', 'English', 'common_swear_words', false),
  ('Dumbass', 'English', 'common_swear_words', true),
  ('Jackass', 'English', 'common_swear_words', true),
  ('Dipshit', 'English', 'common_swear_words', true),
  ('Shithead', 'English', 'common_swear_words', true),
  ('Son of a bitch', 'English', 'common_swear_words', true),
  ('Goddamn', 'English', 'common_swear_words', true),
  ('Porn', 'English', 'sexual_vulgarities', true),
  ('Horny', 'English', 'sexual_vulgarities', true),
  ('Blowjob', 'English', 'sexual_vulgarities', true),
  ('Handjob', 'English', 'sexual_vulgarities', true),
  ('Cum', 'English', 'sexual_vulgarities', false),
  ('Cumshot', 'English', 'sexual_vulgarities', true),
  ('Jizz', 'English', 'sexual_vulgarities', true),
  ('Masturbate', 'English', 'sexual_vulgarities', true),
  ('Masturbation', 'English', 'sexual_vulgarities', true),
  ('Nudes', 'English', 'sexual_vulgarities', true),
  ('Tits', 'English', 'sexual_vulgarities', true),
  ('Boobs', 'English', 'sexual_vulgarities', true),
  ('Idiot', 'English', 'insults_and_derogatory_terms', true),
  ('Moron', 'English', 'insults_and_derogatory_terms', true),
  ('Retard', 'English', 'insults_and_derogatory_terms', true),
  ('Stupid', 'English', 'insults_and_derogatory_terms', true),
  ('Dumb', 'English', 'insults_and_derogatory_terms', true),
  ('Loser', 'English', 'insults_and_derogatory_terms', true),
  ('Freak', 'English', 'insults_and_derogatory_terms', true),
  ('Scumbag', 'English', 'insults_and_derogatory_terms', true),
  ('Trash', 'English', 'insults_and_derogatory_terms', false),
  ('Sucker', 'English', 'insults_and_derogatory_terms', true),
  ('Psycho', 'English', 'insults_and_derogatory_terms', true),
  ('Freaking', 'English', 'insults_and_derogatory_terms', true)
on conflict do nothing;

-- =====================================================================
-- 20261201000020_stricter_matching.sql
-- =====================================================================
-- Stricter photo and text matching (polish 6).
--
-- What was wrong: matching ranked every open report by how close the numbers were, then only a fixed
-- cut-off hid the weakest. A category match added a tiny bonus but never mattered, and nothing told
-- the person WHY two items were called similar. A bracelet and a T-shirt could therefore show up together.
--
-- What changes:
--   1. Category first. Two items are only compared when their categories fit (same category, a listed
--      neighbour such as accessories and electronics, or "others"). Everything else is rejected, however
--      close the numbers are.
--   2. A similarity percentage. The raw closeness is turned into 0 to 100 using settings for each kind of
--      comparison (photo with photo, words with words, photo with words), because those score very differently.
--   3. Conservative cut-off. Under 50 percent is never shown as a match. When the category of a searched photo
--      is not known, the bar is higher (70 percent).
--   4. The answer says why: category compared, percentage, level, and the reason when rejected.

-- ---------- Settings (change them in the SQL editor; see docs/PHASE8_MATCHING_SETUP.md) ----------
insert into public.app_settings (key, value, description) values
  ('match_floor_image', '0.55', 'Photo with photo: the closeness that counts as 0 percent. Measure it with scripts/eval-matching.mjs.'),
  ('match_ceiling_image', '0.92', 'Photo with photo: the closeness that counts as 100 percent.'),
  ('match_floor_text', '0.50', 'Words with words: the closeness that counts as 0 percent.'),
  ('match_ceiling_text', '0.85', 'Words with words: the closeness that counts as 100 percent.'),
  ('match_floor_cross', '0.30', 'Photo with words: the closeness that counts as 0 percent.'),
  ('match_ceiling_cross', '0.60', 'Photo with words: the closeness that counts as 100 percent.'),
  ('match_min_percent', '50', 'Lowest similarity percentage that is shown as a possible match.'),
  ('match_unknown_category_min_percent', '70', 'Lowest percentage when the category of a searched photo is not known.')
on conflict (key) do nothing;

-- ---------- Which categories may be compared ----------
-- Same category always fits, and "others" fits everything. These are the extra neighbours.
create table public.category_compat (
  a text not null check (a ~ '^[a-z-]{2,40}$'),
  b text not null check (b ~ '^[a-z-]{2,40}$'),
  primary key (a, b),
  check (a < b)
);
alter table public.category_compat enable row level security;
revoke all on public.category_compat from anon, authenticated;
grant select, insert, update, delete on public.category_compat to authenticated;
create policy category_compat_admin_all on public.category_compat
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

insert into public.category_compat (a, b) values
  ('accessories', 'electronics'),            -- smart watches, earbuds
  ('accessories', 'personal-belongings'),    -- bags, wallets, keys
  ('personal-belongings', 'school-supplies') -- pouches, bottles with stationery
on conflict do nothing;

create function public.categories_compatible(p_a text, p_b text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_a is null or p_b is null or p_a = p_b or p_a = 'others' or p_b = 'others'
      or exists (select 1 from public.category_compat c where c.a = least(p_a, p_b) and c.b = greatest(p_a, p_b))
$$;

create function public.match_percent(p_cos real, p_floor real, p_ceiling real)
returns integer
language sql immutable
set search_path = ''
as $$
  select round(100 * greatest(0, least(1, (p_cos - p_floor) / nullif(p_ceiling - p_floor, 0))))::integer
$$;

create function public.match_level(p_percent integer)
returns text
language sql immutable
set search_path = ''
as $$
  select case when p_percent >= 90 then 'very_high' when p_percent >= 75 then 'high' when p_percent >= 50 then 'possible' else 'low' end
$$;

create function public.match_setting(p_key text, p_default real)
returns real
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select value::real from public.app_settings where key = p_key), p_default)
$$;

revoke all on function public.categories_compatible(text, text) from public, anon, authenticated;
revoke all on function public.match_percent(real, real, real) from public, anon, authenticated;
revoke all on function public.match_level(integer) from public, anon, authenticated;
revoke all on function public.match_setting(text, real) from public, anon, authenticated;

-- ---------- Replace the two matching functions ----------
drop function public.find_similar_reports(uuid, integer);
drop function public.match_by_embedding(real[], public.report_type, integer);

-- Closest open reports of the other type for one of the caller's own reports.
create function public.find_similar_reports(p_report_id uuid, p_limit integer default 8)
returns table (
  report_id uuid, similarity real, percent integer, level text, same_category boolean,
  category_slug text, compared_as text, accepted boolean, reason text
)
language plpgsql security definer stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_me record;
  v_min real := public.match_setting('match_min_percent', 50);
  v_fi real := public.match_setting('match_floor_image', 0.55);
  v_ci real := public.match_setting('match_ceiling_image', 0.92);
  v_ft real := public.match_setting('match_floor_text', 0.50);
  v_ct real := public.match_setting('match_ceiling_text', 0.85);
  v_fx real := public.match_setting('match_floor_cross', 0.30);
  v_cx real := public.match_setting('match_ceiling_cross', 0.60);
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Your account cannot do this right now.' using errcode = '42501';
  end if;

  select r.id, r.type, r.reporter_id, r.category_id, cat.slug as slug, e.embedding, e.source
    into v_me
    from public.reports r
    join public.categories cat on cat.id = r.category_id
    left join public.item_embeddings e on e.report_id = r.id
   where r.id = p_report_id;
  if not found or (v_me.reporter_id <> v_uid and not public.is_admin()) then
    raise exception 'Report not found.' using errcode = 'P0002';
  end if;
  if v_me.embedding is null then
    return;
  end if;

  return query
    with scored as (
      select c.id as rid,
             (select sum(a * b) from unnest(v_me.embedding, ce.embedding) as t(a, b))::real as sim,
             cc.slug as slug,
             case when v_me.source = 'image' and ce.source = 'image' then 'image'
                  when v_me.source = 'text' and ce.source = 'text' then 'text'
                  else 'cross' end as mode
        from public.reports c
        join public.categories cc on cc.id = c.category_id
        join public.item_embeddings ce on ce.report_id = c.id
       where c.type <> v_me.type
         and c.status = 'open'
         and not c.is_hidden
         and c.reporter_id <> v_me.reporter_id
    ), judged as (
      select s.rid, s.sim, s.slug, s.mode,
             public.match_percent(s.sim,
               case s.mode when 'image' then v_fi when 'text' then v_ft else v_fx end,
               case s.mode when 'image' then v_ci when 'text' then v_ct else v_cx end) as pct,
             public.categories_compatible(v_me.slug, s.slug) as fits
        from scored s
    ), final as (
      select j.*, (j.fits and j.pct >= v_min) as ok from judged j
    ), picked as (
      (select f.* from final f where f.ok order by f.pct desc, f.sim desc limit least(greatest(coalesce(p_limit, 8), 1), 20))
      union all
      (select f.* from final f where not f.ok
        and not exists (select 1 from final g where g.ok)
        order by f.sim desc limit 1)
    )
    select p.rid, p.sim, p.pct, public.match_level(p.pct), v_me.slug = p.slug, p.slug, p.mode, p.ok,
           case when p.ok then null when not p.fits then 'different_category' else 'low_similarity' end
      from picked p
     order by p.ok desc, p.pct desc, p.sim desc;
end;
$$;

-- "Search by photo": a photo that is not a report (turned into numbers by the Worker) against open reports.
-- p_category is what the Worker detected, or what the person chose. Null means "not sure".
create function public.match_by_embedding(
  p_embedding real[], p_type public.report_type default null, p_limit integer default 12, p_category text default null
)
returns table (
  report_id uuid, similarity real, percent integer, level text, same_category boolean,
  category_slug text, compared_as text, accepted boolean, reason text
)
language plpgsql security definer stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_q real[];
  v_min real := public.match_setting('match_min_percent', 50);
  v_min_unknown real := public.match_setting('match_unknown_category_min_percent', 70);
  v_fi real := public.match_setting('match_floor_image', 0.55);
  v_ci real := public.match_setting('match_ceiling_image', 0.92);
  v_fx real := public.match_setting('match_floor_cross', 0.30);
  v_cx real := public.match_setting('match_ceiling_cross', 0.60);
  v_bar real;
begin
  if (select auth.uid()) is null or not public.is_active_user() then
    raise exception 'Your account cannot do this right now.' using errcode = '42501';
  end if;
  if p_category is not null and p_category !~ '^[a-z-]{2,40}$' then
    raise exception 'The category is not valid.' using errcode = '22023';
  end if;
  v_q := public.normalize_embedding(p_embedding);
  v_bar := case when p_category is null then greatest(v_min, v_min_unknown) else v_min end;

  return query
    with scored as (
      select c.id as rid,
             (select sum(a * b) from unnest(v_q, ce.embedding) as t(a, b))::real as sim,
             cc.slug as slug,
             case when ce.source = 'image' then 'image' else 'cross' end as mode
        from public.reports c
        join public.categories cc on cc.id = c.category_id
        join public.item_embeddings ce on ce.report_id = c.id
       where c.status = 'open'
         and not c.is_hidden
         and (p_type is null or c.type = p_type)
    ), judged as (
      select s.rid, s.sim, s.slug, s.mode,
             public.match_percent(s.sim,
               case s.mode when 'image' then v_fi else v_fx end,
               case s.mode when 'image' then v_ci else v_cx end) as pct,
             public.categories_compatible(p_category, s.slug) as fits
        from scored s
    ), final as (
      select j.*, (j.fits and j.pct >= v_bar) as ok from judged j
    ), picked as (
      (select f.* from final f where f.ok order by f.pct desc, f.sim desc limit least(greatest(coalesce(p_limit, 12), 1), 24))
      union all
      (select f.* from final f where not f.ok
        and not exists (select 1 from final g where g.ok)
        order by f.sim desc limit 1)
    )
    select p.rid, p.sim, p.pct, public.match_level(p.pct), p_category is not null and p_category = p.slug, p.slug, p.mode, p.ok,
           case when p.ok then null when not p.fits then 'different_category' else 'low_similarity' end
      from picked p
     order by p.ok desc, p.pct desc, p.sim desc;
end;
$$;

revoke all on function public.find_similar_reports(uuid, integer) from public, anon, authenticated;
revoke all on function public.match_by_embedding(real[], public.report_type, integer, text) from public, anon, authenticated;
grant execute on function public.find_similar_reports(uuid, integer) to authenticated;
grant execute on function public.match_by_embedding(real[], public.report_type, integer, text) to authenticated;

-- =====================================================================
-- 20261201000021_handover_photo.sql
-- =====================================================================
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

-- =====================================================================
-- 20261202000022_mascot_avatars.sql
-- =====================================================================
-- CUAgain: twelve mascot avatars.
--
-- The artwork is drawn in the app (one SVG per key), so this only needs the keys and names.
-- The old placeholder avatars (avatar-1 .. avatar-8) are removed; anyone who had picked one
-- simply falls back to a mascot picked from their username until they choose their own.
-- New accounts get a random mascot at sign-up.

delete from public.avatars where key ~ '^avatar-[0-9]+$';

insert into public.avatars (key, label, sort_order) values
  ('bear',      'Bear',      1),
  ('bunny',     'Bunny',     2),
  ('cat',       'Cat',       3),
  ('dog',       'Dog',       4),
  ('penguin',   'Penguin',   5),
  ('frog',      'Frog',      6),
  ('panda',     'Panda',     7),
  ('duck',      'Duck',      8),
  ('koala',     'Koala',     9),
  ('fox',       'Fox',      10),
  ('hamster',   'Hamster',  11),
  ('capybara',  'Capybara', 12)
on conflict (key) do update set label = excluded.label, sort_order = excluded.sort_order, is_active = true;

-- Give every new profile a random mascot when it has none.
create or replace function public.assign_default_avatar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.avatar_id is null then
    select a.id into new.avatar_id
      from public.avatars a
     where a.is_active
     order by random()
     limit 1;
  end if;
  return new;
end;
$fn$;

revoke all on function public.assign_default_avatar() from public, anon, authenticated;

create trigger profiles_default_avatar
  before insert on public.profiles
  for each row execute function public.assign_default_avatar();

-- Existing accounts with no avatar get one too, so everyone has a stable mascot.
update public.profiles p
   set avatar_id = (select a.id from public.avatars a where a.is_active order by md5(a.key || p.id::text) limit 1)
 where p.avatar_id is null;
