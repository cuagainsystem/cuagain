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
