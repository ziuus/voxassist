import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { syntheticWav } from "./audioFixture";
import { MAX_AUDIO_UPLOAD_BYTES, MAX_RECORDING_REQUEST_BYTES } from "../lib/audioUpload";
import { GET as list, POST as create } from "../app/api/recordings/route";
import { GET as detail, PATCH, DELETE } from "../app/api/recordings/[id]/route";
import { GET as audio } from "../app/api/recordings/[id]/audio/route";
import { POST as chat } from "../app/api/chat/route";
import { POST as liveToken } from "../app/api/gemini/live-token/route";
import { POST as liveChunk } from "../app/api/gemini/live-chunk/route";
import { POST as report } from "../app/api/recordings/[id]/report/route";
import { POST as transcribe } from "../app/api/recordings/[id]/transcribe/route";
import { POST as retry } from "../app/api/recordings/[id]/retry/route";
import { GET as events } from "../app/api/recordings/[id]/events/route";

const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ra = "11111111-1111-4111-8111-111111111111";
const rb = "22222222-2222-4222-8222-222222222222";
const date = "2025-01-01";
function row(id: string, owner: string) {
  return {
    external_id: id, user_id: owner, title: "Fictional admin note", date,
    transcript: "Fictional scheduling reminder", status: "transcribed",
    audio_storage_key: "recordings/" + owner + "/" + id + "/" + id + ".wav",
    audio_file_name: id + ".wav", audio_mime_type: "audio/wav",
    created_at: date, updated_at: date,
  };
}
const request = (token?: string, method = "GET", body?: string | FormData) =>
  new NextRequest("http://localhost/api/recordings", {
    method, headers: token ? { authorization: "Bearer " + token } : undefined, body,
  });
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const json = (body: unknown, status = 200) => Response.json(body, { status });

test("recording access authenticates caller and isolates two synthetic users", async (t) => {
  const cwd = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "voxassist-ownership-"));
  process.chdir(tmp);
  process.env.PROD = "false";
  process.env.NEXT_PUBLIC_DEMO_MODE = "false";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_synthetic";
  process.env.AUDIO_STORAGE_MODE = "local";
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  const rows = [row(ra, a), row(rb, b)];
  let mutations = 0;
  let authCalls = 0;
  let restCalls = 0;
  let returnForeignRow = false;
  let insertErrorCode: string | undefined;
  let lastInsert: ReturnType<typeof row> | undefined;
  t.after(() => {
    process.chdir(cwd);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const ownerFile = path.join("data", "uploads", a, ra, ra + ".wav");
  fs.mkdirSync(path.dirname(ownerFile), { recursive: true });
  fs.writeFileSync(ownerFile, "synthetic-audio-fixture");

  // Transport mock only: the real Supabase SDK and route authentication/queries run.
  // No real requests may escape this test.
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    assert.equal(url.hostname, "example.invalid", "unexpected external network request");
    const method = init?.method || (input instanceof Request ? input.method : "GET");
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const token = headers.get("authorization");
    const owner = token === "Bearer actor-a" ? a : token === "Bearer actor-b" ? b : null;
    if (url.pathname === "/auth/v1/user") {
      authCalls++;
      if (token === "Bearer invalid-owner") return json({ id: "not-a-uuid" });
      return owner
        ? json({ id: owner, email: "fictional@example.invalid", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: date })
        : json({ code: "bad_jwt", message: "invalid token" }, 401);
    }
    assert.equal(url.pathname, "/rest/v1/recordings");
    restCalls++;
    assert.ok(owner, "PostgREST request lacked the verified bearer token");
    const id = url.searchParams.get("external_id")?.replace("eq.", "");
    if (method === "POST") {
      mutations++;
      const payload = JSON.parse(String(init?.body));
      assert.equal(payload.user_id, owner, "create must use verified actor owner");
      lastInsert = payload;
      if (insertErrorCode) return json({ code: insertErrorCode, message: "synthetic rejection", details: null, hint: null }, 409);
      rows.push(payload);
      return new Response(null, { status: 201 });
    }
    assert.equal(url.searchParams.get("user_id"), "eq." + owner, "owner filter missing");
    const matching = rows.filter((r) => r.user_id === owner && (!id || r.external_id === id));
    if (method === "GET") {
      // Deliberately return both owners for list; app must independently filter result.
      if (!id) return json(rows);
      return json(returnForeignRow && !matching.length ? rows.filter((r) => r.external_id === id) : matching);
    }
    mutations++;
    if (method === "PATCH") {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.user_id, owner);
      matching.forEach((r) => Object.assign(r, body));
    } else if (method === "DELETE") {
      for (const match of matching) rows.splice(rows.indexOf(match), 1);
    } else assert.fail("unexpected mutation " + method);
    return json(matching.map((r) => ({ external_id: r.external_id })));
  });

  await t.test("anonymous, invalid token and invalid UUID are denied before querying records", async () => {
    assert.equal((await list(request())).status, 401);
    assert.equal(authCalls, 0);
    assert.equal((await list(request("invalid-token"))).status, 401);
    assert.equal((await list(request("invalid-owner"))).status, 401);
    assert.equal(restCalls, 0);
  });

  await t.test("verified list is scoped by owner and independently filters unexpected rows", async () => {
    const [one, two] = await Promise.all([list(request("actor-a")), list(request("actor-b"))]);
    assert.equal(one.status, 200);
    assert.equal(two.status, 200);
    assert.equal(one.headers.get("Cache-Control"), "no-store");
    assert.deepEqual((await one.json()).map((r: any) => r.id), [ra]);
    assert.deepEqual((await two.json()).map((r: any) => r.id), [rb]);
  });

  await t.test("cross-owner read, edit, delete and audio all deny; legitimate owner can read", async () => {
    const before = mutations;
    returnForeignRow = true;
    assert.equal((await detail(request("actor-b"), context(ra))).status, 404);
    assert.equal((await PATCH(request("actor-b", "PATCH", '{"title":"wrong owner"}'), context(ra))).status, 404);
    assert.equal((await DELETE(request("actor-b", "DELETE"), context(ra))).status, 404);
    assert.equal((await audio(request("actor-b"), context(ra))).status, 404);
    assert.equal(mutations, before);
    returnForeignRow = false;
    assert.equal((await detail(request("actor-a"), context(ra))).status, 200);
    const playback = await audio(request("actor-a"), context(ra));
    assert.equal(playback.status, 200);
    assert.equal(await playback.text(), "synthetic-audio-fixture");
  });

  await t.test("owner and storage key cannot be changed, legitimate text edits and creates work", async () => {
    const before = mutations;
    assert.equal((await PATCH(request("actor-a", "PATCH", JSON.stringify({ userId: b })), context(ra))).status, 400);
    assert.equal((await PATCH(request("actor-a", "PATCH", JSON.stringify({ audioStorageKey: rows[1].audio_storage_key })), context(ra))).status, 400);
    assert.equal(mutations, before);
    assert.equal((await PATCH(request("actor-a", "PATCH", '{"title":"Fictional updated title"}'), context(ra))).status, 200);
    assert.equal(rows[0].title, "Fictional updated title");
    const form = new FormData();
    form.set("title", "Fictional new note");
    form.set("userId", b);
    form.set("transcript", "Fictional note");
    assert.equal((await create(request("actor-a", "POST", form))).status, 400);
    form.delete("userId");
    const result = await create(request("actor-a", "POST", form));
    assert.equal(result.status, 201);
    const created = await result.json();
    assert.equal(rows.find((r) => r.external_id === created.id)?.user_id, a);
    assert.equal((await DELETE(request("actor-a", "DELETE"), context(created.id))).status, 200);
    assert.equal(rows.some((r) => r.external_id === created.id), false);
  });

  await t.test("foreign audio-key metadata is refused even for an owned row", async () => {
    const key = rows[0].audio_storage_key;
    rows[0].audio_storage_key = rows[1].audio_storage_key;
    assert.equal((await audio(request("actor-a"), context(ra))).status, 404);
    assert.equal((await DELETE(request("actor-a", "DELETE"), context(ra))).status, 409);
    rows[0].audio_storage_key = key;
    assert.equal(fs.existsSync(ownerFile), true);
  });

  await t.test("reused orphan record ID never grants access to the former owner's audio", async () => {
    const original = rows[0];
    // Model an orphaned audio file after old metadata deletion: the new foreign row
    // legally owns the same external_id but cannot claim the former owner's object.
    rows[0] = { ...original, user_id: b };
    try {
      assert.equal((await detail(request("actor-b"), context(ra))).status, 200);
      assert.equal((await audio(request("actor-b"), context(ra))).status, 404);
      assert.equal((await DELETE(request("actor-b", "DELETE"), context(ra))).status, 409);
      assert.equal(fs.existsSync(ownerFile), true);
      rows[0].audio_storage_key = "recordings/" + ra + "/" + ra + ".wav";
      assert.equal((await audio(request("actor-b"), context(ra))).status, 404);
      assert.equal((await DELETE(request("actor-b", "DELETE"), context(ra))).status, 409);
    } finally {
      rows[0] = original;
    }
  });

  await t.test("new uploaded audio creates owner-scoped keys and local files", async () => {
    const form = new FormData();
    form.set("title", "Fictional audio upload");
    form.set("audio", new File([new Uint8Array(syntheticWav())], "../../untrusted.html", { type: "audio/wav" }));
    const response = await create(request("actor-a", "POST", form));
    assert.equal(response.status, 201);
    const item = await response.json();
    assert.equal(item.audioStorageKey, "recordings/" + a + "/" + item.id + "/" + item.id + ".wav");
    const file = path.join("data", "uploads", a, item.id, item.id + ".wav");
    assert.deepEqual(fs.readFileSync(file), syntheticWav());
    assert.equal(item.audioMimeType, "audio/wav");
    const playback = await audio(request("actor-a"), context(item.id));
    assert.equal(playback.headers.get("Content-Type"), "audio/wav");
    assert.equal(playback.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal((await audio(request("actor-b"), context(item.id))).status, 404);
    assert.equal((await DELETE(request("actor-a", "DELETE"), context(item.id))).status, 200);
    assert.equal(fs.existsSync(file), false);
  });

  await t.test("unsafe upload type, mismatched signature and excessive size reject before mutation", async () => {
    const before = mutations;
    const submit = (file: File) => {
      const form = new FormData();
      form.set("title", "Synthetic invalid upload");
      form.set("audio", file);
      return create(request("actor-a", "POST", form));
    };
    const oversizedHeader = new NextRequest("http://localhost/api/recordings", {
      method: "POST", headers: { authorization: "Bearer actor-a", "content-type": "multipart/form-data; boundary=x", "content-length": String(MAX_RECORDING_REQUEST_BYTES + 1) }, body: "x",
    });
    assert.equal((await create(oversizedHeader)).status, 413);
    assert.equal(oversizedHeader.bodyUsed, false);
    assert.equal((await submit(new File(["<html>fictional</html>"], "anything.html", { type: "text/html" }))).status, 415);
    assert.equal((await submit(new File(["<html>fictional</html>"], "fake.wav", { type: "audio/wav" }))).status, 415);
    assert.equal((await submit(new File([new Uint8Array(MAX_AUDIO_UPLOAD_BYTES + 1)], "oversized.wav", { type: "audio/wav" }))).status, 413);
    const invalid = new FormData();
    invalid.append("title", "duplicate");
    invalid.append("title", "second");
    invalid.set("transcript", "Fictional");
    assert.equal((await create(request("actor-a", "POST", invalid))).status, 400);
    assert.equal(mutations, before);
  });

  await t.test("only definitely rejected new local blobs roll back; ambiguous failure preserves file", async () => {
    const form = new FormData();
    form.set("title", "Fictional rejected note");
    form.set("audio", new File([new Uint8Array(syntheticWav())], "fake.wav", { type: "audio/wav" }));
    insertErrorCode = "23505";
    assert.equal((await create(request("actor-a", "POST", form))).status, 503);
    assert.ok(lastInsert);
    const failed = path.join("data", "uploads", a, lastInsert.external_id, lastInsert.audio_file_name);
    assert.equal(fs.existsSync(failed), false);
    assert.equal(fs.existsSync(ownerFile), true);
    insertErrorCode = "PGRST000";
    assert.equal((await create(request("actor-a", "POST", form))).status, 503);
    assert.ok(lastInsert);
    const uncertain = path.join("data", "uploads", a, lastInsert.external_id, lastInsert.audio_file_name);
    assert.equal(fs.existsSync(uncertain), true);
    insertErrorCode = undefined;
  });

  await t.test("unfinished chat, events and provider routes deny access before any provider calls", async () => {
    const before = restCalls;
    assert.equal((await chat(request(undefined, "POST", "{}"))).status, 401);
    assert.equal((await liveToken(request(undefined, "POST"))).status, 401);
    assert.equal((await chat(request("actor-a", "POST", "{}"))).status, 503);
    assert.equal((await liveToken(request("actor-a", "POST"))).status, 503);
    assert.equal((await liveChunk(request("actor-a", "POST", "{}"))).status, 503);
    assert.equal((await events(request("actor-a"), context(ra))).status, 503);
    for (const invoke of [report, transcribe, retry]) {
      assert.equal((await invoke(request(undefined, "POST"), context(ra))).status, 401);
      assert.equal((await invoke(request("actor-a", "POST"), context(ra))).status, 503);
    }
    process.env.NEXT_PUBLIC_DEMO_MODE = "true";
    // Even if a demo host has provider keys, these routes cannot spend or enqueue.
    for (const invoke of [report, transcribe, retry]) {
      assert.equal((await invoke(request(undefined, "POST"), context(ra))).status, 503);
    }
    process.env.NEXT_PUBLIC_DEMO_MODE = "false";
    assert.equal(restCalls, before);
  });

  await t.test("missing backend or secret key fail closed for bearer requests", async () => {
    const before = authCalls;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    assert.equal((await list(request("actor-a"))).status, 503);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_secret_synthetic";
    assert.equal((await list(request("actor-a"))).status, 503);
    assert.equal(authCalls, before);
    assert.equal(fs.existsSync("data/demo"), false);
  });
});
