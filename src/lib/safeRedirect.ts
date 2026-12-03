/**
 * Accept only same-origin in-app paths from `?redirect=` style parameters or storage.
 * `startsWith("/")` alone admits `//evil.com` and `/\evil.com`, which browsers treat as another host.
 */
export function safeInternalPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // Must be a single leading slash followed by something that is not another slash or a backslash.
  if (!/^\/(?![\/\\])/.test(raw)) return null;
  // No control characters (tab/newline are stripped by URL parsers and can turn "/\t/evil.com" into "//evil.com").
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
  return raw;
}
