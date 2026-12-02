import { useSyncExternalStore } from 'react';
import { isMascotKey, type MascotKey } from '../components/avatar/mascotData';
import { supabase } from './supabaseClient';

/*
  Looks up which mascot each username has chosen. Many avatars appear at once (a chat, a list),
  so names are collected for a moment and fetched in one request, then remembered.
  Avatars are public profile data, so the database lets any signed-in person read them.
*/
const known = new Map<string, MascotKey | null>();
const wanted = new Set<string>();
const asked = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
let timer: number | undefined;

function changed() {
  version += 1;
  listeners.forEach((listener) => listener());
}

async function flush() {
  timer = undefined;
  const names = [...wanted];
  wanted.clear();
  if (names.length === 0) return;

  let rows: { username: string; avatar: { key: string } | null }[] = [];
  try {
    const result = supabase ? await supabase.from('profiles').select('username, avatar:avatars(key)').in('username', names) : null;
    rows = (result?.data ?? []) as unknown as typeof rows;
  } catch {
    rows = [];
  }
  const byName = new Map(rows.map((row) => [row.username.toLowerCase(), row.avatar?.key]));
  for (const name of names) {
    const key = byName.get(name.toLowerCase());
    known.set(name.toLowerCase(), isMascotKey(key) ? key : null);
  }
  changed();
}

function request(username: string) {
  const id = username.toLowerCase();
  if (known.has(id) || asked.has(id) || !supabase) return;
  asked.add(id);
  wanted.add(username);
  timer ??= window.setTimeout(flush, 30);
}

/** The mascot someone chose, null when they have not chosen one, or undefined while it loads. */
export function useMascotKey(username: string): MascotKey | null | undefined {
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
  );
  request(username);
  const id = username.toLowerCase();
  if (!supabase) return null;
  return known.has(id) ? known.get(id) : undefined;
}

/** Called after a person saves a new mascot so every avatar of theirs updates at once. */
export function rememberMascot(username: string, key: MascotKey) {
  known.set(username.toLowerCase(), key);
  changed();
}
