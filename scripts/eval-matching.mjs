#!/usr/bin/env node
/*
  Measures how well photo matching works on YOUR photos, and suggests cut-offs for
  SIMILAR_FROM and VERY_SIMILAR_FROM in src/utils/matching.ts.

  Folder layout (you make it):
    eval/lost/umbrella-1.jpg      a photo as someone would take it when REPORTING a lost item
    eval/found/umbrella-1.jpg     a photo of the SAME item as the finder would take it
    eval/lost/umbrella-1.txt      (optional) the words the owner would write for that item
    ...
  A lost and a found file with the same name (before the extension) are the same item. Add some
  items that have no partner too (only in lost/ or only in found/): they act as "wrong answers".

  Run:
    CF_ACCOUNT_ID=... CF_API_TOKEN=... node scripts/eval-matching.mjs [folder]

  CF_API_TOKEN needs the "Workers AI" permission (Cloudflare dashboard, My Profile, API Tokens).
  Every photo and every text is one model call and counts toward your free daily allowance, so
  start with 10 to 20 pairs. Nothing here touches your Supabase data.
*/
import { readdir, readFile } from 'node:fs/promises';
import { extname, basename, join } from 'node:path';

const MODEL = '@cf/google/embeddinggemma-2';
const DIMENSIONS = 768;
const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const accountId = process.env.CF_ACCOUNT_ID;
const token = process.env.CF_API_TOKEN;
const root = process.argv[2] ?? 'eval';

if (!accountId || !token) {
  console.error('Set CF_ACCOUNT_ID and CF_API_TOKEN first. See the comment at the top of this file.');
  process.exit(1);
}

let calls = 0;

async function run(input) {
  calls += 1;
  const response = await fetch(`${process.env.CF_API_BASE ?? "https://api.cloudflare.com/client/v4"}/accounts/${accountId}/ai/run/${MODEL}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const reason = payload.errors?.[0]?.message ?? `HTTP ${response.status}`;
    throw new Error(`Cloudflare refused the request: ${reason}`);
  }
  const vector = payload.result?.data?.[0]?.embedding ?? payload.result?.data?.[0];
  if (!Array.isArray(vector) || vector.length !== DIMENSIONS) throw new Error('Unexpected answer from the model.');
  return normalise(vector);
}

function normalise(vector) {
  const length = Math.sqrt(vector.reduce((sum, n) => sum + n * n, 0)) || 1;
  return vector.map((n) => n / length);
}

const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);

async function embedImage(path) {
  const bytes = await readFile(path);
  const type = IMAGE_TYPES[extname(path).toLowerCase()];
  const url = `data:${type};base64,${bytes.toString('base64')}`;
  return run({ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url } }] }], dimensions: DIMENSIONS });
}

// Same wording as the Worker: a lost item's words are a "query", a found item's words are a "document".
const embedQuery = (words) => run({ input: [`task: search result | query: ${words}`], dimensions: DIMENSIONS });

async function listItems(folder) {
  const names = await readdir(join(root, folder)).catch(() => []);
  const items = new Map();
  for (const file of names) {
    const ext = extname(file).toLowerCase();
    const key = basename(file, extname(file));
    const entry = items.get(key) ?? {};
    if (IMAGE_TYPES[ext]) entry.image = join(root, folder, file);
    if (ext === '.txt') entry.text = join(root, folder, file);
    items.set(key, entry);
  }
  return items;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return NaN;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[index];
}

function summarise(label, queries, found) {
  // queries: [{ key, vector }]; found: [{ key, vector }]
  const real = [];
  const wrong = [];
  let hit1 = 0, hit3 = 0, hit5 = 0, tested = 0;
  const foundKeys = new Set(found.map((f) => f.key));

  for (const query of queries) {
    const ranked = found.map((f) => ({ key: f.key, score: dot(query.vector, f.vector) })).sort((a, b) => b.score - a.score);
    for (const row of ranked) (row.key === query.key ? real : wrong).push(row.score);
    if (!foundKeys.has(query.key)) continue;
    tested += 1;
    const position = ranked.findIndex((row) => row.key === query.key);
    if (position < 1) hit1 += 1;
    if (position < 3) hit3 += 1;
    if (position < 5) hit5 += 1;
  }

  if (tested === 0) {
    console.log(`\n${label}: no matching pairs found, so nothing to measure.`);
    return null;
  }

  real.sort((a, b) => a - b);
  wrong.sort((a, b) => a - b);
  const pct = (n) => `${Math.round((n / tested) * 100)}%`;
  const f = (n) => (Number.isNaN(n) ? 'n/a' : n.toFixed(2));

  console.log(`\n=== ${label} (${tested} pairs, ${found.length} candidates each) ===`);
  console.log(`The right item is ranked first:       ${pct(hit1)}`);
  console.log(`The right item is in the top 3:       ${pct(hit3)}`);
  console.log(`The right item is in the top 5:       ${pct(hit5)}`);
  console.log(`Score of the RIGHT item   (low / median / high): ${f(real[0])} / ${f(percentile(real, 50))} / ${f(real[real.length - 1])}`);
  console.log(`Score of WRONG items      (median / 95th / highest): ${f(percentile(wrong, 50))} / ${f(percentile(wrong, 95))} / ${f(wrong[wrong.length - 1])}`);

  if (tested < 10) console.log('Fewer than 10 pairs: treat these numbers as rough. Add more items for a trustworthy answer.');

  // "Similar" should sit above almost every wrong answer but below the typical right one.
  // "Very similar" should sit above every wrong answer seen, and not above the typical right one.
  const similarFrom = Math.min(Math.max(percentile(wrong, 95), 0.3), percentile(real, 50), 0.9);
  const veryFrom = Math.min(Math.max(wrong[wrong.length - 1], percentile(real, 50)), 0.95);
  return { similarFrom, veryFrom };
}

async function main() {
  const lost = await listItems('lost');
  const foundItems = await listItems('found');
  if (lost.size === 0 || foundItems.size === 0) {
    console.error(`Put photos in ${join(root, 'lost')} and ${join(root, 'found')} first. See the top of this file.`);
    process.exit(1);
  }

  const total = [...lost.values(), ...foundItems.values()].filter((e) => e.image).length + [...lost.values()].filter((e) => e.text).length;
  console.log(`About to make ${total} calls to Workers AI (your free allowance is 10,000 neurons a day).`);

  const foundVectors = [];
  for (const [key, entry] of foundItems) if (entry.image) foundVectors.push({ key, vector: await embedImage(entry.image) });

  const lostImages = [];
  const lostTexts = [];
  for (const [key, entry] of lost) {
    if (entry.image) lostImages.push({ key, vector: await embedImage(entry.image) });
    if (entry.text) lostTexts.push({ key, vector: await embedQuery((await readFile(entry.text, 'utf8')).trim()) });
  }

  const photo = summarise('Photo of lost item against photos of found items', lostImages, foundVectors);
  const words = summarise('Words of lost item against photos of found items', lostTexts, foundVectors);

  const pick = photo ?? words;
  if (pick) {
    const similar = Math.round(pick.similarFrom * 100) / 100;
    const very = Math.max(similar + 0.05, Math.round(pick.veryFrom * 100) / 100);
    console.log('\nSuggested cut-offs for src/utils/matching.ts (a starting point, check them against the numbers above):');
    console.log(`  export const SIMILAR_FROM = ${similar};`);
    console.log(`  export const VERY_SIMILAR_FROM = ${very};`);
    if (photo && words) console.log('Words against photos usually score lower than photo against photo. If the second block is much lower, keep the lower cut-off.');
  }
  console.log(`\nDone. ${calls} calls made.`);
}

main().catch((error) => {
  console.error(`\nStopped: ${error.message}`);
  process.exit(1);
});
