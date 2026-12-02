/**
 * Where to go after login: `?redirect=` when it is a same-origin path,
 * otherwise /dashboard. Prevents open redirects ("//evil.com", "https://…",
 * and "/\t/evil.com", which URL parsing turns into "//evil.com").
 * Pure (no "@/…" imports) so vitest can load it.
 */
export const DEFAULT_LOGIN_REDIRECT = "/dashboard";

/** Placeholder origin used only to check where a path would resolve. */
const PROBE_ORIGIN = "https://same-origin.invalid";

function isSameOriginPath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  try {
    // router.replace() resolves the path like this: tabs/newlines are dropped
    // and "\" counts as "/", so "/\t/evil.com" would leave the app.
    const url = new URL(path, PROBE_ORIGIN);
    return url.origin === PROBE_ORIGIN && !/^\/login\/?$/.test(url.pathname);
  } catch {
    return false;
  }
}

export function getSafeRedirect(search: string | null | undefined): string {
  let raw: string | null = null;
  try {
    raw = search ? new URLSearchParams(search).get("redirect") : null;
  } catch {
    raw = null;
  }
  const candidate = raw || DEFAULT_LOGIN_REDIRECT;
  return isSameOriginPath(candidate) ? candidate : DEFAULT_LOGIN_REDIRECT;
}

/** Keep the requested app destination and discard LINE's bootstrap parameters. */
export function buildLoginForCurrentPage(pathname: string, search: string): string {
  const query = new URLSearchParams(search);
  for (const key of ["liff.state", "liff.referrer", "lineAppVersion", "access_token"]) {
    query.delete(key);
  }
  const params = query.toString();
  const target = isSameOriginPath(pathname) && pathname !== "/"
    ? `${pathname}${params ? `?${params}` : ""}`
    : DEFAULT_LOGIN_REDIRECT;
  return `/login?${new URLSearchParams({ redirect: target })}`;
}