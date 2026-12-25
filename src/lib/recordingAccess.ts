import { AsyncLocalStorage } from "node:async_hooks";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { getRuntimeConfig } from "./env";
import { StorageUnavailableError } from "./storageSafety";

type RecordingActor = { id: string; client: SupabaseClient };
const actorContext = new AsyncLocalStorage<RecordingActor>();

export class RecordingAccessError extends Error {
  constructor(public readonly status: 401 | 503) {
    super(status === 401 ? "Authentication required" : "Authenticated recording access unavailable");
  }
}

export function requireRecordingActor(): RecordingActor {
  const actor = actorContext.getStore();
  if (!actor) throw new RecordingAccessError(401);
  return actor;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isPublicAnonKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    // Legacy anon JWT key. Explicitly reject service-role JWTs and secret keys.
    const payload = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8"));
    return payload.role === "anon";
  } catch {
    return false;
  }
}

async function authenticate(request: NextRequest): Promise<RecordingActor> {
  const match = request?.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i);
  if (!match) throw new RecordingAccessError(401);
  const token = match[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon || url.includes("your_project_id") || !isPublicAnonKey(anon)) {
    throw new StorageUnavailableError();
  }

  // Verify identity at the Auth service; never trust a decoded token/client-supplied ID.
  // The same bearer token reaches PostgREST, so database RLS remains in effect.
  let client: SupabaseClient;
  try {
    client = createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });
  } catch {
    throw new StorageUnavailableError();
  }
  const { data, error } = await client.auth.getUser(token).catch(() => { throw new StorageUnavailableError(); });
  if (error) {
    if (error.status === undefined || error.status >= 500 || error.status === 0) {
      throw new StorageUnavailableError();
    }
    throw new RecordingAccessError(401);
  }
  if (!data.user || !UUID.test(data.user.id)) throw new RecordingAccessError(401);
  return { id: data.user.id, client };
}

export function accessFailure(error: unknown): NextResponse | undefined {
  if (error instanceof RecordingAccessError) {
    return NextResponse.json({ error: error.message }, {
      status: error.status, headers: { "Cache-Control": "no-store" },
    });
  }
  if (error instanceof StorageUnavailableError) {
    return NextResponse.json({ error: "Storage unavailable; try again later." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}

export function withRecordingAccess<Args extends unknown[]>(
  handler: (request: NextRequest, ...args: Args) => Promise<NextResponse>,
  mode: "owned" | "demo-only" | "disabled" = "owned"
) {
  return async (request: NextRequest, ...args: Args): Promise<NextResponse> => {
    try {
      if (getRuntimeConfig().demoMode) {
        if (mode === "disabled") throw new RecordingAccessError(503);
        const response = await handler(request, ...args);
        response.headers.set("Cache-Control", "no-store");
        return response;
      }
      const actor = await authenticate(request);
      // Processing, chat and tokens need their own provider and job-ownership design.
      // Do not authorize unfinished normal-mode data flows just because identity is valid.
      if (mode !== "owned") throw new RecordingAccessError(503);
      const response = await actorContext.run(actor, () => handler(request, ...args));
      response.headers.set("Cache-Control", "no-store");
      return response;
    } catch (error) {
      const response = accessFailure(error);
      if (response) return response;
      throw error;
    }
  };
}
