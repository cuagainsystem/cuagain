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
