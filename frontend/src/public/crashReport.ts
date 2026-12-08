import { PUBLIC_API_BASE } from './api';

/**
 * Crash reports, page side. The local backend keeps a report of a failure it
 * did not expect and names it with a `report_id` in its error answer. This
 * file passes such ids to the prompt (`CrashReportPrompt.tsx`), which asks the
 * user whether to send. Nothing is sent without that click, and the page
 * itself never contacts coilem.com: the backend does.
 */

const OFFER_EVENT = 'coilem:crash-report';
const PAGE_REPORT_PAUSE_MS = 60_000;

let lastPageReportAt = 0;

/** Offer the report the backend named in an error answer, if it named one. */
export function offerCrashReport(payload: unknown): void {
  const id = (payload as { report_id?: unknown } | null)?.report_id;
  if (typeof id === 'string' && /^[0-9a-f]{16}$/.test(id)) {
    window.dispatchEvent(new CustomEvent(OFFER_EVENT, { detail: id }));
  }
}

export function onCrashReportOffered(listener: (reportId: string) => void): () => void {
  const handle = (event: Event) => listener((event as CustomEvent<string>).detail);
  window.addEventListener(OFFER_EVENT, handle);
  return () => window.removeEventListener(OFFER_EVENT, handle);
}

async function call(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${PUBLIC_API_BASE}${path}`, init);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** The report exactly as it would be sent, for the user to read first. */
export function readCrashReport(reportId: string): Promise<{ report: unknown; destination: string }> {
  return call(`/crash-reports/${reportId}`) as Promise<{ report: unknown; destination: string }>;
}

export function sendCrashReport(reportId: string): Promise<unknown> {
  return call(`/crash-reports/${reportId}/send`, { method: 'POST' });
}

export function discardCrashReport(reportId: string): Promise<unknown> {
  return call(`/crash-reports/${reportId}`, { method: 'DELETE' }).catch(() => undefined);
}

/**
 * Hand an error the page caught to the backend, which keeps only the error's
 * type and the positions in coilEM's own scripts, and offer the result.
 * At most one a minute: a broken view can throw on every frame.
 */
export function reportPageError(error: unknown): void {
  if (!(error instanceof Error) || !error.stack) return;
  // A request the page cancelled itself is not a crash.
  if (error.name === 'AbortError') return;
  const now = Date.now();
  if (now - lastPageReportAt < PAGE_REPORT_PAUSE_MS) return;
  lastPageReportAt = now;
  call('/crash-reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: error.name.slice(0, 80), stack: error.stack.slice(0, 16_000) }),
  }).then(offerCrashReport).catch(() => undefined);
}

/** Report errors nothing else caught. Called once, when the page starts. */
export function watchForPageErrors(): void {
  window.addEventListener('error', (event) => reportPageError(event.error));
  window.addEventListener('unhandledrejection', (event) => reportPageError(event.reason));
}
