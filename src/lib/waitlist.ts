import { WAITLIST_ROLES, type WaitlistRole } from "./waitlist-shared";
export type Signup = { email: string; role: WaitlistRole | null; consent: true };
export type WaitlistConfig = { url: string; key: string; contactEmail: string };
export type StoreResult = "accepted" | "closed" | "unavailable";
export const MAX_WAITLIST_BODY_BYTES = 2048;

export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)) return null;
  const [local, domain] = email.split("@");
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..") ||
      domain.split(".").some((label) => label.length > 63)) return null;
  return email;
}

function serverKey(value: string): boolean {
  if (value.startsWith("sb_secret_")) return true;
  try {
    // Legacy server JWT shape check only; actual authorization is the backend's responsibility.
    return JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString("utf8")).role === "service_role";
  } catch {
    return false;
  }
}

export function getWaitlistConfig(env: NodeJS.ProcessEnv = process.env): WaitlistConfig | null {
  if (env.VOX_WAITLIST_ENABLED !== "true" || env.VOX_WAITLIST_STORE_CONFIRMED !== "dedicated-private-free") return null;
  const key = env.VOX_WAITLIST_SUPABASE_SERVER_KEY || "";
  const contactEmail = normalizeEmail(env.VOX_WAITLIST_CONTACT_EMAIL);
  if (!serverKey(key) || !contactEmail) return null;
  try {
    const url = new URL(env.VOX_WAITLIST_SUPABASE_URL || "");
    if (url.protocol !== "https:" || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) ||
      url.port || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return { url: url.origin, key, contactEmail };
  } catch {
    return null;
  }
}

export class WaitlistInputError extends Error {
  constructor(public readonly status: 400 | 413 | 415, message: string) { super(message); }
}

export async function readSignup(request: Request): Promise<Signup> {
  const type = request.headers.get("content-type") || "";
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(type)) {
    throw new WaitlistInputError(415, "Use UTF-8 JSON.");
  }
  const length = request.headers.get("content-length");
  if (length !== null) {
    if (!/^\d+$/.test(length)) throw new WaitlistInputError(400, "Invalid request.");
    if (Number(length) > MAX_WAITLIST_BODY_BYTES) throw new WaitlistInputError(413, "Request too large.");
  }
  if (!request.body) throw new WaitlistInputError(400, "Missing signup details.");
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_WAITLIST_BODY_BYTES);
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.byteLength > bytes.length) {
        void reader.cancel().catch(() => {});
        throw new WaitlistInputError(413, "Request too large.");
      }
      bytes.set(value, total);
      total += value.byteLength;
    }
  } catch (error) {
    if (error instanceof WaitlistInputError) throw error;
    throw new WaitlistInputError(400, "Unable to read signup details.");
  } finally {
    reader.releaseLock();
  }
  let body: unknown;
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, total));
    body = JSON.parse(source);
  } catch {
    throw new WaitlistInputError(400, "Invalid signup details.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new WaitlistInputError(400, "Invalid signup details.");
  const fields = body as Record<string, unknown>;
  const seen = new Set<string>();
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '"') continue;
    const start = i;
    for (i++; i < source.length; i++) {
      if (source[i] === "\\") i++;
      else if (source[i] === '"') break;
    }
    let next = i + 1;
    while (next < source.length && /\s/.test(source[next])) next++;
    if (source[next] !== ":") continue;
    const key = JSON.parse(source.slice(start, i + 1)) as string;
    if (seen.has(key)) throw new WaitlistInputError(400, "Duplicate signup field.");
    seen.add(key);
  }
  if (Object.keys(fields).some((key) => !["email", "role", "consent"].includes(key))) {
    throw new WaitlistInputError(400, "Only email, optional role and consent are accepted.");
  }
  const email = normalizeEmail(fields.email);
  if (!email || fields.consent !== true) throw new WaitlistInputError(400, "Enter a valid email and agree to beta updates.");
  const role = fields.role === undefined || fields.role === null || fields.role === "" ? null : fields.role;
  if (role !== null && !WAITLIST_ROLES.includes(role as WaitlistRole)) throw new WaitlistInputError(400, "Choose an available role.");
  return { email, role: role as WaitlistRole | null, consent: true };
}

/** Dedicated waitlist project only. No fallback to prototype DB, local files, Gist or fake store. */
export async function persistSignup(config: WaitlistConfig, signup: Signup): Promise<StoreResult> {
  try {
    const headers: Record<string, string> = {
      apikey: config.key,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    };
    // Supabase legacy JWT service keys require a bearer JWT. Secret API keys are
    // passed as apikey only; never send these credentials to a browser.
    if (!config.key.startsWith("sb_secret_")) headers.Authorization = "Bearer " + config.key;
    const response = await fetch(config.url + "/rest/v1/rpc/voxassist_waitlist_join_v1", {
      method: "POST", headers, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ p_email: signup.email, p_role: signup.role, p_consent: signup.consent }),
    });
    if (!response.ok) return "unavailable";
    const receipt: unknown = await response.json();
    return receipt === true ? "accepted" : receipt === false ? "closed" : "unavailable";
  } catch {
    // Ambiguous outcome: never claim a receipt; unique insert makes retries safe.
    return "unavailable";
  }
}
