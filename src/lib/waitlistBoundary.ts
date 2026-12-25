/** The public build is waitlist-only, independent of old sessions or env flags. */
export function isWaitlistRouteAllowed(pathname: string, method: string): boolean {
  if (pathname === "/api/waitlist") return method === "POST";
  if (method !== "GET" && method !== "HEAD") return false;
  return pathname === "/" || pathname === "/sw.js" || pathname === "/favicon.ico" ||
    pathname === "/favicon.svg" || pathname === "/robots.txt" ||
    pathname.startsWith("/_next/static/") || pathname.startsWith("/icons/");
}

/** Browser-origin defense-in-depth. A direct client can spoof Origin/Host;
 * this is not an authorization or rate-limit mechanism.
 */
export function isSameWaitlistOrigin(request: Request, fallbackUrl: URL): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded && forwarded !== "https" && forwarded !== "http") return false;
  const protocol = forwarded ? forwarded + ":" : fallbackUrl.protocol;
  if (protocol !== "https:" && protocol !== "http:") return false;
  // Next.js may canonicalize its internal hostname (e.g. localhost even when
  // the browser used 127.0.0.1). Compare against the inbound Host, not that alias.
  const host = request.headers.get("host") || fallbackUrl.host;
  try {
    const expected = new URL(protocol + "//" + host);
    if (expected.username || expected.password || expected.pathname !== "/" || expected.search || expected.hash) return false;
    return origin === expected.origin;
  } catch {
    return false;
  }
}
