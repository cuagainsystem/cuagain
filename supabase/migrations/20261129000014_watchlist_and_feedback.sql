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
