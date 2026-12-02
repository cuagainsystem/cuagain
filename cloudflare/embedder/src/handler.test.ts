import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest, classify, resetLabelCache, OBJECT_LABELS, DIMENSIONS, type Env } from './handler.ts';

const TOKEN = 'aaa.bbb.ccc';
const REPORT = '3f2b8c1e-5d4a-4e7b-9a10-2c6d8e9f0a1b';
const ORIGIN = 'https://site.pages.dev';
const PNG = 'data:image/png;base64,' + Buffer.from('fake-png-bytes').toString('base64');
const vec = () => Array.from({ length: DIMENSIONS }, (_, i) => (i === 0 ? 1 : 0));

type Call = { url: string; method: string; auth: string | null; apikey: string | null; body: string | null };

function setup(options: { quota?: { status: number; body?: unknown }; report?: unknown; images?: unknown; fileOk?: boolean; ai?: (input: unknown) => unknown; setStatus?: number } = {}) {
  const calls: Call[] = [];
  const aiCalls: unknown[] = [];
  const order: string[] = [];
  const env: Env = {
    AI: {
      run: async (_model, input) => {
        order.push('ai');
        aiCalls.push(input);
        if (options.ai) return options.ai(input);
        return { data: [{ embedding: vec() }] };
      },
    },
    SUPABASE_URL: 'https://x.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    ALLOWED_ORIGINS: ORIGIN,
  };
  const fakeFetch = (async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({ url, method: init.method ?? 'GET', auth: headers.Authorization ?? null, apikey: headers.apikey ?? null, body: (init.body as string) ?? null });
    const path = url.replace('https://x.supabase.co', '');
    if (path.includes('/rpc/consume_embedding_quota')) {
      order.push('quota');
      const q = options.quota ?? { status: 204 };
      return new Response(q.body ? JSON.stringify(q.body) : null, { status: q.status });
    }
    if (path.includes('/rpc/set_report_embedding')) {
      order.push('set');
      return options.setStatus ? new Response(JSON.stringify({ code: 'P0002', message: 'Report not found.' }), { status: options.setStatus }) : new Response(null, { status: 204 });
    }
    if (path.startsWith('/rest/v1/reports?')) {
      return Response.json(options.report ?? [{ type: 'found', title: 'Blue bottle', description: 'Dented', categories: { restricts_public_image: false } }]);
    }
    if (path.startsWith('/rest/v1/item_images?')) {
      return Response.json(options.images ?? []);
    }
    if (path.startsWith('/storage/v1/object/authenticated/item-images/')) {
      return options.fileOk === false ? new Response('no', { status: 404 }) : new Response(new Uint8Array(Buffer.from('fake-png-bytes')), { status: 200 });
    }
    return new Response('?', { status: 500 });
  }) as unknown as typeof fetch;
  const send = (path: string, body: unknown, headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}`, Origin: ORIGIN }) =>
    handleRequest(new Request('https://w.example' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }), env, { fetch: fakeFetch });
  return { send, calls, aiCalls, order, env, fakeFetch };
}

test('answers the browser preflight only for allowed sites', async () => {
  const { env, fakeFetch } = setup();
  const ok = await handleRequest(new Request('https://w.example/embed-image', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), env, { fetch: fakeFetch });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  const no = await handleRequest(new Request('https://w.example/embed-image', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env, { fetch: fakeFetch });
  assert.equal(no.headers.get('Access-Control-Allow-Origin'), null);
});

test('refuses a site that is not allowed, before doing anything', async () => {
  const { send, calls, aiCalls } = setup();
  const res = await send('/embed-image', { image: PNG }, { Authorization: `Bearer ${TOKEN}`, Origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  assert.equal(calls.length + aiCalls.length, 0);
});

test('refuses a request with no token and never calls the model', async () => {
  const { send, aiCalls, calls } = setup();
  const res = await send('/embed-image', { image: PNG }, { Origin: ORIGIN });
  assert.equal(res.status, 401);
  assert.equal(aiCalls.length + calls.length, 0);
});

test('search photo: counts the quota first, then returns the vector', async () => {
  resetLabelCache();
  const { send, order, aiCalls, calls } = setup();
  const res = await send('/embed-image', { image: PNG });
  assert.equal(res.status, 200);
  const data = (await res.json()) as { embedding: number[]; model: string };
  assert.equal(data.embedding.length, DIMENSIONS);
  assert.equal(data.model, '@cf/google/embeddinggemma-2');
  // The quota is counted before any model call. A second model call names the object (phrases are cached afterwards).
  assert.deepEqual(order.slice(0, 2), ['quota', 'ai']);
  const input = aiCalls[0] as { messages: { content: { type: string; image_url: { url: string } }[] }[]; dimensions: number };
  assert.equal(input.dimensions, DIMENSIONS);
  assert.equal(input.messages[0].content[0].image_url.url, PNG);
  assert.equal(calls[0].auth, `Bearer ${TOKEN}`);
  assert.equal(calls[0].apikey, 'sb_publishable_test');
});

test('search photo: a bad or oversized image is refused before any quota or model use', async () => {
  const { send, order } = setup();
  assert.equal((await send('/embed-image', { image: 'data:text/html;base64,AAAA' })).status, 400);
  assert.equal((await send('/embed-image', { image: 'https://example.com/a.png' })).status, 400);
  assert.equal((await send('/embed-image', {})).status, 400);
  const big = 'data:image/png;base64,' + 'A'.repeat(6 * 1024 * 1024);
  assert.equal((await send('/embed-image', { image: big })).status, 413);
  assert.deepEqual(order, []);
});

test('a used-up daily limit gives a friendly 429 and the model is not called', async () => {
  const { send, aiCalls } = setup({ quota: { status: 400, body: { code: '53400', message: 'You have used all of today\'s photo matches. Please try again tomorrow.' } } });
  const res = await send('/embed-image', { image: PNG });
  assert.equal(res.status, 429);
  assert.match(((await res.json()) as { message: string }).message, /try again tomorrow/);
  assert.equal(aiCalls.length, 0);
});

test('an invalid or expired sign-in gives 401, a blocked account 403', async () => {
  assert.equal((await setup({ quota: { status: 401, body: { code: 'PGRST301' } } }).send('/embed-image', { image: PNG })).status, 401);
  assert.equal((await setup({ quota: { status: 403, body: { code: '42501' } } }).send('/embed-image', { image: PNG })).status, 403);
});

test('report with a photo: embeds the photo and stores it as an image vector', async () => {
  const { send, calls, aiCalls, order } = setup({ images: [{ storage_path: 'u1/r1/a b.png', mime_type: 'image/png' }] });
  const res = await send('/embed-report', { report_id: REPORT });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, source: 'image' });
  assert.deepEqual(order, ['quota', 'ai', 'set']);
  const input = aiCalls[0] as { messages: { content: { image_url: { url: string } }[] }[] };
  assert.equal(input.messages[0].content[0].image_url.url, PNG);
  const set = calls.find((c) => c.url.includes('set_report_embedding'))!;
  const sent = JSON.parse(set.body!) as { p_report_id: string; p_source: string; p_model: string; p_embedding: number[] };
  assert.equal(sent.p_report_id, REPORT);
  assert.equal(sent.p_source, 'image');
  assert.equal(sent.p_embedding.length, DIMENSIONS);
  assert.ok(calls.find((c) => c.url.includes('/storage/v1/object/authenticated/item-images/u1/r1/a%20b.png')));
  assert.ok(calls.every((c) => c.auth === `Bearer ${TOKEN}`));
});

test('report in a restricted category: the photo is never fetched or sent, only the words', async () => {
  const { send, calls, aiCalls } = setup({
    report: [{ type: 'found', title: 'School ID', description: 'Blue lanyard', categories: { restricts_public_image: true } }],
    images: [{ storage_path: 'u1/r1/id.png', mime_type: 'image/png' }],
  });
  const res = await send('/embed-report', { report_id: REPORT });
  assert.deepEqual(await res.json(), { ok: true, source: 'text' });
  assert.equal(calls.some((c) => c.url.includes('item_images') || c.url.includes('/storage/')), false);
  assert.equal('messages' in (aiCalls[0] as object), false);
});

test('report without a photo: lost reports are the question, found reports the answer', async () => {
  const lost = setup({ report: [{ type: 'lost', title: 'Black umbrella', description: 'Long handle', categories: null }] });
  await lost.send('/embed-report', { report_id: REPORT });
  assert.match(((lost.aiCalls[0] as { input: string[] }).input[0]), /^task: search result \| query: Black umbrella\. Long handle/);
  const found = setup({ report: [{ type: 'found', title: 'Black umbrella', description: 'Long handle', categories: null }] });
  await found.send('/embed-report', { report_id: REPORT });
  assert.match(((found.aiCalls[0] as { input: string[] }).input[0]), /^title: Black umbrella \| text: Long handle/);
});

test('a photo that cannot be downloaded falls back to the words', async () => {
  const { send } = setup({ images: [{ storage_path: 'u1/r1/a.png', mime_type: 'image/png' }], fileOk: false });
  assert.deepEqual(await (await send('/embed-report', { report_id: REPORT })).json(), { ok: true, source: 'text' });
});

test('a report that is not yours is refused by the database and passed on as 404', async () => {
  const { send } = setup({ setStatus: 404 });
  assert.equal((await send('/embed-report', { report_id: REPORT })).status, 404);
});

test('a bad report id is refused before quota use', async () => {
  const { send, order } = setup();
  assert.equal((await send('/embed-report', { report_id: 'not-an-id' })).status, 400);
  assert.deepEqual(order, []);
});

test('model failures and odd answers become a calm 503 with no details', async () => {
  const boom = setup({ ai: () => { throw new Error('allowance exhausted: secret detail'); } });
  const res = await boom.send('/embed-image', { image: PNG });
  assert.equal(res.status, 503);
  assert.doesNotMatch(JSON.stringify(await res.json()), /secret/);
  const short = setup({ ai: () => ({ data: [{ embedding: [1, 2, 3] }] }) });
  assert.equal((await short.send('/embed-image', { image: PNG })).status, 503);
  const nan = setup({ ai: () => ({ data: [{ embedding: Array.from({ length: DIMENSIONS }, () => 'x') }] }) });
  assert.equal((await nan.send('/embed-image', { image: PNG })).status, 503);
});

test('only POST to known paths works', async () => {
  const { env, fakeFetch } = setup();
  const get = await handleRequest(new Request('https://w.example/embed-image', { headers: { Authorization: `Bearer ${TOKEN}` } }), env, { fetch: fakeFetch });
  assert.equal(get.status, 405);
  const { send } = setup();
  assert.equal((await send('/other', {})).status, 404);
});

// ---------- Naming the object in a photo ----------
const axis = (i: number) => Array.from({ length: DIMENSIONS }, (_, k) => (k === i ? 1 : 0));
const mix = (i: number, a: number, j: number, b: number) => Array.from({ length: DIMENSIONS }, (_, k) => (k === i ? a : k === j ? b : 0));
const LABEL_VECTORS = OBJECT_LABELS.map((_, index) => axis(index + 1));
const indexOf = (label: string) => OBJECT_LABELS.findIndex((item) => item.label === label);

test('a photo close to "bracelet" is called an accessory', () => {
  const found = classify(mix(0, 0.2, indexOf('bracelet') + 1, 0.9), OBJECT_LABELS, LABEL_VECTORS, 0.02);
  assert.equal(found.label, 'bracelet');
  assert.equal(found.category, 'accessories');
  assert.ok(found.margin >= 0.02);
});

test('a photo close to "t-shirt" is called clothing, never an accessory', () => {
  const found = classify(mix(0, 0.2, indexOf('t-shirt') + 1, 0.9), OBJECT_LABELS, LABEL_VECTORS, 0.02);
  assert.equal(found.category, 'clothing');
  assert.notEqual(found.category, 'accessories');
});

test('two close categories are reported as not sure', () => {
  const image = Array.from({ length: DIMENSIONS }, (_, k) => (k === indexOf('bracelet') + 1 ? 0.7 : k === indexOf('t-shirt') + 1 ? 0.69 : 0));
  const found = classify(image, OBJECT_LABELS, LABEL_VECTORS, 0.05);
  assert.equal(found.category, null);
  assert.equal(found.alternatives.length, 3);
});

test('two phrases from the same category do not count as being unsure', () => {
  const image = Array.from({ length: DIMENSIONS }, (_, k) => (k === indexOf('bracelet') + 1 ? 0.7 : k === indexOf('necklace') + 1 ? 0.69 : 0));
  assert.equal(classify(image, OBJECT_LABELS, LABEL_VECTORS, 0.05).category, 'accessories');
});

test('/embed-image returns the detected category along with the numbers', async () => {
  resetLabelCache();
  const { send } = setup({
    ai: (input) => {
      const body = input as { input?: string[] };
      if (body.input) return { data: body.input.map((_, i) => ({ embedding: axis(i + 1) })) };
      return { data: [{ embedding: mix(0, 0.2, indexOf('umbrella') + 1, 0.9) }] };
    },
  });
  const res = await send('/embed-image', { image: PNG });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { embedding: number[]; detected: { label: string; category: string } };
  assert.equal(body.embedding.length, DIMENSIONS);
  assert.equal(body.detected.label, 'umbrella');
  assert.equal(body.detected.category, 'personal-belongings');
});

test('/embed-image still works when naming the object fails', async () => {
  resetLabelCache();
  const { send } = setup();
  const res = await send('/embed-image', { image: PNG });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { detected: unknown };
  assert.equal(body.detected, null);
});
