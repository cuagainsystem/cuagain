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
