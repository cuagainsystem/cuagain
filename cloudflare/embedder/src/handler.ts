/*
  CUAgain embedder.

  Turns a report (its photo, or its words) or a search photo into a vector using Workers AI.
  It holds NO Supabase secrets: every database and storage call is made with the signed-in
  person's own token, so the database's own rules decide what that person may see and change.
  Before any model call it asks the database to count the request against the daily limits,
  which also proves the token is real.
*/

export const MODEL = '@cf/google/embeddinggemma-2';
export const DIMENSIONS = 768;
export const IMAGE_BUCKET = 'item-images';
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export type Env = {
  AI: { run: (model: string, input: unknown) => Promise<unknown> };
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  ALLOWED_ORIGINS: string;
};

type Deps = { fetch: typeof fetch };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA_URI = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((item) => item.trim()).filter(Boolean);
  const headers: Record<string, string> = { Vary: 'Origin' };
  if (allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Max-Age'] = '600';
  }
  return headers;
}

function json(body: unknown, status: number, extra: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });
}

export async function handleRequest(request: Request, env: Env, deps: Deps = { fetch: (...args) => fetch(...args) }): Promise<Response> {
  const cors = corsHeaders(request, env);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  try {
    const origin = request.headers.get('Origin');
    if (origin && !cors['Access-Control-Allow-Origin']) throw new HttpError(403, 'This site is not allowed to use photo matching.');
    if (request.method !== 'POST') throw new HttpError(405, 'Use POST.');

    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token || token.split('.').length !== 3) throw new HttpError(401, 'Please sign in first.');

    const path = new URL(request.url).pathname;
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      throw new HttpError(400, 'The request was not valid.');
    }

    const supa = makeSupabase(env, token, deps.fetch);

    if (path === '/embed-image') {
      const image = parseImage(body.image);
      await supa.consumeQuota();
      const embedding = await embed(env, { messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: image } }] }], dimensions: DIMENSIONS });
      return json({ embedding, model: MODEL }, 200, cors);
    }

    if (path === '/embed-report') {
      const reportId = typeof body.report_id === 'string' ? body.report_id : '';
      if (!UUID.test(reportId)) throw new HttpError(400, 'The request was not valid.');

      await supa.consumeQuota();
      const report = await supa.getReport(reportId);
      let source: 'image' | 'text' = 'text';
      let embedding: number[];

      const image = report.restricted ? null : await supa.getPrimaryImage(reportId);
      if (image) {
        source = 'image';
        embedding = await embed(env, { messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: image } }] }], dimensions: DIMENSIONS });
      } else {
        const words = `${report.title}. ${report.description}`.slice(0, 1500);
        // Lost reports act as the question; found reports act as the answers.
        const input = report.type === 'lost' ? `task: search result | query: ${words}` : `title: ${report.title} | text: ${report.description}`.slice(0, 1700);
        embedding = await embed(env, { input: [input], dimensions: DIMENSIONS });
      }

      await supa.setEmbedding(reportId, embedding, source);
      return json({ ok: true, source }, 200, cors);
    }

    throw new HttpError(404, 'Not found.');
  } catch (error) {
    if (error instanceof HttpError) return json({ message: error.message }, error.status, cors);
    return json({ message: 'Photo matching is not available right now. Please try again later.' }, 503, cors);
  }
}

function parseImage(value: unknown): string {
  if (typeof value !== 'string') throw new HttpError(400, 'Choose a photo first.');
  const match = DATA_URI.exec(value);
  if (!match) throw new HttpError(400, 'Use a JPG, PNG or WebP photo.');
  if (Math.floor((match[2].length * 3) / 4) > MAX_IMAGE_BYTES) throw new HttpError(413, 'That photo is too large.');
  return value;
}

async function embed(env: Env, input: unknown): Promise<number[]> {
  const result = (await env.AI.run(MODEL, input)) as { data?: { embedding?: unknown }[] };
  const vector = result?.data?.[0]?.embedding;
  if (!Array.isArray(vector) || vector.length !== DIMENSIONS || !vector.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    throw new Error('Unexpected model answer');
  }
  return vector as number[];
}

function makeSupabase(env: Env, token: string, doFetch: typeof fetch) {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` };

  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    return doFetch(`${base}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
  }

  async function rpc(name: string, args: unknown): Promise<Response> {
    return call(`/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) });
  }

  async function mapFailure(response: Response): Promise<never> {
    let code = '';
    let message = '';
    try {
      const data = (await response.json()) as { code?: string; message?: string };
      code = data.code ?? '';
      message = data.message ?? '';
    } catch {
      /* not JSON */
    }
    if (response.status === 401 || code === 'PGRST301') throw new HttpError(401, 'Please sign in again.');
    if (code === '42501') throw new HttpError(403, 'Your account cannot use photo matching right now.');
    if (code === '53400') throw new HttpError(429, message || 'Photo matching is busy for today. Please try again tomorrow.');
    if (code === 'P0002') throw new HttpError(404, 'Report not found.');
    throw new HttpError(502, 'Photo matching is not available right now. Please try again later.');
  }

  return {
    async consumeQuota(): Promise<void> {
      const response = await rpc('consume_embedding_quota', {});
      if (!response.ok) await mapFailure(response);
    },

    async getReport(id: string): Promise<{ type: 'lost' | 'found'; title: string; description: string; restricted: boolean }> {
      const response = await call(`/rest/v1/reports?id=eq.${id}&select=type,title,description,categories(restricts_public_image)`);
      if (!response.ok) await mapFailure(response);
      const rows = (await response.json()) as { type: 'lost' | 'found'; title: string; description: string; categories: { restricts_public_image: boolean } | null }[];
      if (rows.length === 0) throw new HttpError(404, 'Report not found.');
      return { type: rows[0].type, title: rows[0].title, description: rows[0].description ?? '', restricted: rows[0].categories?.restricts_public_image === true };
    },

    /** The main photo as a data link, or null when there is none. Never throws for a missing photo. */
    async getPrimaryImage(id: string): Promise<string | null> {
      const list = await call(`/rest/v1/item_images?report_id=eq.${id}&is_primary=eq.true&select=storage_path,mime_type&limit=1`);
      if (!list.ok) return null;
      const rows = (await list.json()) as { storage_path: string; mime_type: string }[];
      if (rows.length === 0) return null;
      const file = await call(`/storage/v1/object/authenticated/${IMAGE_BUCKET}/${rows[0].storage_path.split('/').map(encodeURIComponent).join('/')}`);
      if (!file.ok) return null;
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `data:${rows[0].mime_type};base64,${btoa(binary)}`;
    },

    async setEmbedding(id: string, embedding: number[], source: 'image' | 'text'): Promise<void> {
      const response = await rpc('set_report_embedding', { p_report_id: id, p_embedding: embedding, p_source: source, p_model: MODEL });
      if (!response.ok) await mapFailure(response);
    },
  };
}
