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
