import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from '../config/env';

/*
  Sends a short, safe description of an UNEXPECTED fault to the error log (Phase 7).

  - It does not use the Supabase client, so a failure while reporting can never loop back here.
  - It never throws. Reporting a problem must not cause another one.
  - It sends only a source, a short message, a code and the page path. Never form values,
    passwords, tokens, message text or evidence. The database cleans the text again anyway.
  - Expected problems (wrong password, validation messages, 4xx answers) are not reported.
*/

export type ErrorReport = {
  /** Where it happened, for example "ui.render", "auth", "database", "uploads". */
  source: string;
  severity?: 'warning' | 'error' | 'critical';
  message: string;
  code?: string;
  context?: { path?: string; status?: string; kind?: string };
};

const MAX_PER_MINUTE = 5;
const SAME_PROBLEM_MS = 60_000;
const recent = new Map<string, number>();
let windowStart = 0;
let sentInWindow = 0;

/** Removes ids and file names from a URL path so the log never holds a person's or an item's id. */
export function safePath(path: string): string {
  return path
    .replace(/\/storage\/v1\/object\/(sign\/)?([a-z-]+)\/.*/i, '/storage/v1/object/$2')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .slice(0, 120);
}

export function reportError(report: ErrorReport): void {
  try {
    if (!isSupabaseConfigured) return;

    const now = Date.now();
    const message = report.message.replace(/\s+/g, ' ').trim().slice(0, 300) || 'Unknown error';
    const key = `${report.source}|${message}`;
    const last = recent.get(key);
    if (last !== undefined && now - last < SAME_PROBLEM_MS) return;

    if (now - windowStart > 60_000) {
      windowStart = now;
      sentInWindow = 0;
    }
    if (sentInWindow >= MAX_PER_MINUTE) return;
    sentInWindow += 1;
    recent.set(key, now);
    if (recent.size > 50) recent.clear();

    void fetch(`${supabaseUrl}/rest/v1/rpc/log_client_error`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: supabasePublishableKey },
      body: JSON.stringify({
        p_source: report.source,
        p_severity: report.severity ?? 'error',
        p_message: message,
        p_code: report.code ?? null,
        p_context: { ...report.context, path: report.context?.path ?? safePath(window.location.pathname) },
      }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Nothing to do. Reporting is best effort.
  }
}

/** Catches faults that no screen handled: script errors and promises nobody caught. */
export function installGlobalErrorHandlers(): void {
  window.addEventListener('error', (event) => {
    const text = event.message || '';
    // Browsers raise these for harmless reasons or for scripts we do not own.
    if (!text || text === 'Script error.' || text.startsWith('ResizeObserver loop')) return;
    reportError({ source: 'ui.runtime', message: text, context: { kind: 'error' } });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason: unknown = event.reason;
    const text = reason instanceof Error ? `${reason.name}: ${reason.message}` : typeof reason === 'string' ? reason : 'Unhandled promise rejection';
    const chunk = /dynamically imported module|Loading chunk|Importing a module script failed/i.test(text);
    reportError({ source: chunk ? 'ui.chunk' : 'ui.runtime', severity: chunk ? 'warning' : 'error', message: text, context: { kind: 'rejection' } });
  });
}
