import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "../app/api/waitlist/route";
import { getWaitlistConfig, readSignup, MAX_WAITLIST_BODY_BYTES, WaitlistInputError, normalizeEmail } from "../lib/waitlist";
import { isWaitlistRouteAllowed, isSameWaitlistOrigin } from "../lib/waitlistBoundary";
import { proxy } from "../proxy";
import { MANUAL_INTAKE_HREF } from "../lib/waitlist-shared";

const origin = "https://voxassist.example.invalid";
const request = (body: unknown, source = origin) => new NextRequest(origin + "/api/waitlist", {
  method: "POST",
  headers: { "content-type": "application/json", origin: source },
  body: JSON.stringify(body),
});

test("waitlist-only boundary denies legacy routes, existing cookies and bearer sessions", () => {
  for (const path of ["/login", "/dashboard", "/recordings/new", "/recordings/abc", "/chat", "/settings", "/api/auth/session",
    "/api/auth/signin", "/api/recordings", "/api/recordings/abc/audio", "/api/report-templates",
    "/api/chat", "/api/gemini/live-token", "/api/gemini/live-chunk", "/api/health/auth", "/prototype-src/lib/openai.ts"]) {
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
      const req = new NextRequest(origin + path, { method, headers: { cookie: "next-auth.session-token=fictional", authorization: "Bearer synthetic" } });
      assert.equal(proxy(req).status, 404, method + " " + path);
    }
  }
  assert.equal(isWaitlistRouteAllowed("/", "GET"), true);
  assert.equal(isWaitlistRouteAllowed("/sw.js", "GET"), true);
  assert.equal(isWaitlistRouteAllowed("/_next/static/example.js", "GET"), true);
  assert.equal(isWaitlistRouteAllowed("/api/waitlist", "POST"), true);
  assert.equal(isWaitlistRouteAllowed("/api/waitlist", "GET"), false);
  assert.equal(isWaitlistRouteAllowed("/api/waitlist", "PATCH"), false);
});

test("closed/default config ignores old prototype provider/database env", async (t) => {
  const fake = t.mock.method(globalThis, "fetch", async () => assert.fail("no outbound request permitted"));
  assert.equal(getWaitlistConfig({ NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://old.example.invalid", SUPABASE_SERVICE_ROLE_KEY: "synthetic", GOOGLE_API_KEY: "synthetic" }), null);
  Reflect.deleteProperty(process.env, "VOX_WAITLIST_ENABLED");
  const res = await POST(request({ email: "fictional@example.invalid", consent: true }));
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /No email was saved/);
  assert.equal(fake.mock.callCount(), 0);
});

test("signup validates minimal fields, explicit consent, bytes and UTF-8", async () => {
  assert.equal(normalizeEmail("  Fictional@Example.Invalid "), "fictional@example.invalid");
  assert.equal(normalizeEmail("foo@domain"), null);
  assert.equal(normalizeEmail("a..b@example.invalid"), null);
  const valid = await readSignup(request({ email: " Fictional@Example.Invalid ", role: "clinic administration", consent: true }));
  assert.deepEqual(valid, { email: "fictional@example.invalid", role: "clinic administration", consent: true });
  for (const body of [
    { email: "notanemail", consent: true },
    { email: "fictional@example.invalid", consent: false },
    { email: "fictional@example.invalid", consent: true, role: "free text" },
    { email: "fictional@example.invalid", consent: true, notes: "no medical details" },
    { email: "fictional@example.invalid", consent: true, role: ["technology"] },
  ]) await assert.rejects(readSignup(request(body)), WaitlistInputError);
  const duplicate = new Request(origin + "/api/waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: '{"email":"first@example.invalid","email":"second@example.invalid","consent":true}' });
  await assert.rejects(readSignup(duplicate), /Duplicate/);
  const oversized = new Request(origin + "/api/waitlist", { method: "POST", headers: { "content-type": "application/json", "content-length": String(MAX_WAITLIST_BODY_BYTES + 1) }, body: "{}" });
  await assert.rejects(readSignup(oversized), (e: unknown) => e instanceof WaitlistInputError && e.status === 413);
  assert.equal(oversized.bodyUsed, false);
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(new Uint8Array(MAX_WAITLIST_BODY_BYTES / 2 + 1)); },
    cancel() { cancelled = true; },
  });
  const chunked = new Request(origin + "/api/waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: stream, duplex: "half" } as RequestInit & {duplex: "half"});
  await assert.rejects(readSignup(chunked), (e: unknown) => e instanceof WaitlistInputError && e.status === 413);
  assert.equal(cancelled, true);
});

test("actual signup route only claims a receipt after durable RPC confirmation; duplicates indistinguishable", async (t) => {
  Object.assign(process.env, {
    VOX_WAITLIST_ENABLED: "true",
    VOX_WAITLIST_STORE_CONFIRMED: "dedicated-private-free",
    VOX_WAITLIST_SUPABASE_URL: "https://synthetic-proof.supabase.co",
    VOX_WAITLIST_SUPABASE_SERVER_KEY: "sb_secret_synthetic_not_real",
    VOX_WAITLIST_CONTACT_EMAIL: "support@example.invalid",
  });
  t.after(() => {
    for (const k of ["VOX_WAITLIST_ENABLED", "VOX_WAITLIST_STORE_CONFIRMED", "VOX_WAITLIST_SUPABASE_URL", "VOX_WAITLIST_SUPABASE_SERVER_KEY", "VOX_WAITLIST_CONTACT_EMAIL"]) Reflect.deleteProperty(process.env, k);
  });
  const seen = new Set<string>(); // Mocked durable RPC for the test only, never production fallback.
  let fail = false;
  let full = false;
  const outbound = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(input), "https://synthetic-proof.supabase.co/rest/v1/rpc/voxassist_waitlist_join_v1");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("apikey"), "sb_secret_synthetic_not_real");
    assert.equal(headers.get("authorization"), null);
    assert.equal(init?.method, "POST");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    if (fail) return Response.json({ private_error: "not public" }, { status: 500 });
    if (full) return Response.json(false);
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.p_consent, true);
    assert.equal(Object.keys(payload).sort().join(","), "p_consent,p_email,p_role");
    seen.add(payload.p_email);
    return Response.json(true);
  });
  const foreign = await POST(request({ email: "fictional@example.invalid", consent: true }, "https://foreign.invalid"));
  assert.equal(foreign.status, 403);
  assert.equal(outbound.mock.callCount(), 0);
  const invalid = await POST(request({ email: "fictional@example.invalid", consent: false }));
  assert.equal(invalid.status, 400);
  assert.equal(outbound.mock.callCount(), 0);
  const [first, second] = await Promise.all([
    POST(request({ email: " Fictional@EXAMPLE.INVALID ", role: "technology", consent: true })),
    POST(request({ email: "fictional@example.invalid", consent: true })),
  ]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.deepEqual(await first.json(), await second.json());
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.equal(seen.size, 1);
  fail = true;
  const uncertain = await POST(request({ email: "other@example.invalid", consent: true }));
  assert.equal(uncertain.status, 503);
  const error = await uncertain.json();
  assert.match(error.error, /could not be confirmed/);
  assert.equal(JSON.stringify(error).includes("private_error"), false);
  fail = false; full = true;
  const closed = await POST(request({ email: "other@example.invalid", consent: true }));
  assert.equal(closed.status, 503);
});

test("manual email fallback is a real consented draft, not an API receipt", () => {
  const link = new URL(MANUAL_INTAKE_HREF);
  assert.equal(link.protocol, "mailto:");
  assert.equal(link.pathname, "noelyt101@gmail.com");
  assert.equal(link.searchParams.get("subject"), "VoxAssist early access request");
  assert.match(link.searchParams.get("body") || "", /join the VoxAssist early-access list and receive updates/);
  assert.match(link.searchParams.get("body") || "", /No patient or medical information/);
});

test("inbound Host is respected when Next canonicalizes loopback URL; foreign origin still denied", () => {
  const internal = new URL("http://localhost:3000/api/waitlist");
  const req = (host: string, origin: string, proto?: string) => new Request(internal, {
    method: "POST", headers: { host, origin, ...(proto ? { "x-forwarded-proto": proto } : {}) },
  });
  assert.equal(isSameWaitlistOrigin(req("127.0.0.1:3000","http://127.0.0.1:3000"), internal), true);
  assert.equal(isSameWaitlistOrigin(req("127.0.0.1:3000","http://localhost:3000"), internal), false);
  assert.equal(isSameWaitlistOrigin(req("voxassist.example.invalid","https://voxassist.example.invalid","https"), internal), true);
  assert.equal(isSameWaitlistOrigin(req("voxassist.example.invalid","http://voxassist.example.invalid","https"), internal), false);
  assert.equal(isSameWaitlistOrigin(req("voxassist.example.invalid","https://foreign.invalid","https"), internal), false);
  assert.equal(isSameWaitlistOrigin(req("voxassist.example.invalid/path","https://voxassist.example.invalid","https"), internal), false);
});
