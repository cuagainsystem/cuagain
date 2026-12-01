import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from '../config/env';
import { reportError, safePath } from './errorReporter';

/** Which part of the system an address belongs to, so the error log can be filtered by module. */
export function classifyRequest(pathname: string): string {
  if (pathname.startsWith('/auth/')) return 'auth';
  if (pathname.startsWith('/storage/')) return 'uploads';
  if (pathname.startsWith('/functions/')) return 'server.function';
  const target = pathname.replace(/^\/rest\/v1\/(rpc\/)?/, '');
  if (/claim|evidence/.test(target)) return 'claims';
  if (/message|conversation|community|abuse|block|notification/.test(target)) return 'messaging';
  return 'database';
}

/*
  Watches every request to Supabase. A 5xx answer means the server failed, which is never
  the person's fault, so it goes to the error log. 4xx answers are expected (wrong password,
  a rule the database refused) and are left alone. Nothing from the request body is read.
*/
const monitoredFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (response.status >= 500) {
    try {
      // PostgREST answers 500 for our deliberate "not found" refusals (error code P0002). The
      // person gets the plain message, and it is not a server failure, so it stays out of the error log.
      const refusal = await response
        .clone()
        .json()
        .then((body: unknown) => typeof body === 'object' && body !== null && (body as { code?: unknown }).code === 'P0002')
        .catch(() => false);
      if (refusal) return response;

      const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(address);
      if (!url.pathname.includes('log_client_error')) {
        const path = safePath(url.pathname);
        reportError({
          source: classifyRequest(url.pathname),
          message: `Server answered ${response.status} to ${(init?.method ?? 'GET').toUpperCase()} ${path}`,
          code: `http_${response.status}`,
          context: { path, status: String(response.status), kind: 'http' },
        });
      }
    } catch {
      // Monitoring must never break a request.
    }
  }
  return response;
};

/*
  The browser client only ever uses the publishable key. It is safe to expose because
  Row Level Security (Phase 3) decides what each signed-in user can read and write.
  It is null until Supabase is configured, so the app still runs without a backend.
*/
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, { global: { fetch: monitoredFetch } })
  : null;
