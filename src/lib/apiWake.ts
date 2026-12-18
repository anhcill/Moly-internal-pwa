// No interval or keep-alive. A real request after idle triggers one shared, read-only probe.
// Cold start on Railway (.NET boot + MigrateAsync) typically takes 5-15s.
// Fast 502/connection-refused retries span ~18.5s across 8 attempts, capped at a 25s total budget.
const RETRY_BACKOFF_MS = [500, 1_000, 1_500, 2_500, 3_500, 4_500, 5_000] as const;
const MAX_WAKE_DURATION_MS = 25_000;

export type ApiWakeFailureReason = 'maintenance' | 'unavailable' | null;

export function createApiWake(
  probe: (signal: AbortSignal) => Promise<Response>,
  now = Date.now,
  delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
) {
  let lastReady = Number.NEGATIVE_INFINITY;
  let lastFailureReason: ApiWakeFailureReason = null;
  let pending: Promise<boolean> | undefined;

  async function check() {
    const wakeStart = now();
    for (let attempt = 0; attempt <= RETRY_BACKOFF_MS.length; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4_000);
      try {
        const response = await probe(controller.signal);
        if (response.headers.has('X-Maintenance-Mode')) {
          lastFailureReason = 'maintenance';
          return false;
        }
        if (response.ok) {
          const body = (await response.json()) as { success?: boolean };
          if (body?.success === true) {
            lastReady = now();
            lastFailureReason = null;
            return true;
          }
        } else if (![502, 503, 504].includes(response.status)) {
          lastFailureReason = 'unavailable';
          return false;
        }
      } catch {
        // A cold router can close the first connection.
      } finally {
        clearTimeout(timer);
      }

      if (attempt >= RETRY_BACKOFF_MS.length) break;
      const elapsed = now() - wakeStart;
      const remaining = MAX_WAKE_DURATION_MS - elapsed;
      if (remaining <= 0) break;
      const waitMs = Math.min(RETRY_BACKOFF_MS[attempt]!, remaining);
      await delay(waitMs);
    }
    lastFailureReason = 'unavailable';
    return false;
  }

  return {
    ready() {
      const elapsed = now() - lastReady;
      if (elapsed >= 0 && elapsed < 240_000) return Promise.resolve(true);
      pending ??= check().finally(() => { pending = undefined; });
      return pending;
    },
    record(status: number) {
      if (status >= 500 || status === 0) lastReady = Number.NEGATIVE_INFINITY;
      else if (status >= 200 && status < 300) {
        lastReady = now();
        lastFailureReason = null;
      }
    },
    lastFailure(): ApiWakeFailureReason {
      return lastFailureReason;
    },
  };
}
