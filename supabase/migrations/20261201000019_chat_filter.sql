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
