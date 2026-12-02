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
