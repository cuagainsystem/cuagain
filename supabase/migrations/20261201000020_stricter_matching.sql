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
