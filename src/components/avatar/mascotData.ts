export const MASCOT_KEYS = ['bear', 'bunny', 'cat', 'dog', 'penguin', 'frog', 'panda', 'duck', 'koala', 'fox', 'hamster', 'capybara'] as const;
export type MascotKey = (typeof MASCOT_KEYS)[number];

export const MASCOT_LABELS: Record<MascotKey, string> = {
  bear: 'Bear', bunny: 'Bunny', cat: 'Cat', dog: 'Dog', penguin: 'Penguin', frog: 'Frog',
  panda: 'Panda', duck: 'Duck', koala: 'Koala', fox: 'Fox', hamster: 'Hamster', capybara: 'Capybara',
};

export function isMascotKey(value: string | null | undefined): value is MascotKey {
  return !!value && (MASCOT_KEYS as readonly string[]).includes(value);
}

/** A stable mascot for someone who has not picked one yet, chosen from their name. */
export function defaultMascot(seed: string): MascotKey {
  let hash = 0;
  for (const ch of seed.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return MASCOT_KEYS[hash % MASCOT_KEYS.length];
}

