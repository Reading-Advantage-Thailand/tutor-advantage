/** The browser-facing host survives the reverse proxy's internal URL rewrite. */
export function isSameOriginPost(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  return request.method === "POST" && !!host && (
    origin === "https://" + host ||
    (process.env.NODE_ENV !== "production" && origin === "http://" + host)
  );
}

/** Validate transport before sending a browser code or a Tutor bearer credential. */
export function trustedStorytimeUrl(value: string, originOnly: boolean): URL | null {
  try {
    const url = new URL(value);
    const localHttp = process.env.NODE_ENV !== "production" && url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) return null;
    if (url.username || url.password || url.search || url.hash || (originOnly && url.pathname !== "/")) return null;
    return url;
  } catch { return null; }
}
