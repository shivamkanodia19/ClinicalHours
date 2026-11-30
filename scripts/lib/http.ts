/** fetch with timeout + retries + exponential backoff. Never throws on HTTP errors until retries are exhausted. */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  { retries = 3, timeoutMs = 20_000 }: { retries?: number; timeoutMs?: number } = {},
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) return res;
      // 4xx other than 408/429 won't get better by retrying.
      if (res.status < 500 && res.status !== 408 && res.status !== 429) {
        throw new Error(`HTTP ${res.status} for ${redact(url)}`);
      }
      lastErr = new Error(`HTTP ${res.status} for ${redact(url)}`);
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
      if (e instanceof Error && /^HTTP 4\d\d/.test(e.message) && !/HTTP 40[8]|HTTP 429/.test(e.message)) throw e;
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

function redact(url: string): string {
  return url.replace(/(apikey=)[^&]+/i, "$1***");
}
