import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/api/recordings/route";
import { GET as getRecord, PATCH, DELETE } from "../app/api/recordings/[id]/route";
import { GET as getAudio } from "../app/api/recordings/[id]/audio/route";
import { POST as chat } from "../app/api/chat/route";
import { getAllTemplates, createTemplate } from "../lib/templateStorage";
import { getAllRecordings as directDemoRead } from "../lib/localStorage";
import { StorageUnavailableError } from "../lib/storageSafety";

test("recording API isolates synthetic demo storage and fails closed", async (t) => {
  const cwd = process.cwd();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "voxassist-storage-test-"));
  process.chdir(directory);
  t.after(() => {
    process.chdir(cwd);
    fs.rmSync(directory, { recursive: true, force: true });
  });
  for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "GOOGLE_API_KEY", "GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "OPENAI_API_KEY", "AWS_S3_BUCKET", "AWS_S3_REGION"]) delete process.env[key];
  process.env.PROD = "false";
  process.env.NEXT_PUBLIC_DEMO_MODE = "false";
  process.env.RECORDINGS_PERSISTENCE_MODE = "jsonfile";
  process.env.DISABLE_MONGODB = "true";

  const url = "http://localhost/api/recordings";
  const headers = { authorization: "Bearer synthetic-storage-test" };
  const req = new NextRequest(url, { headers });
  const create = () => {
    const formData = new FormData();
    formData.set("title", "[SYNTHETIC] Staff reminder");
    formData.set("transcript", "Fictional reminder to reserve the training room.");
    return POST(new NextRequest(url, { headers, method: "POST", body: formData }));
  };
  const context = { params: Promise.resolve({ id: "demo-fictional-admin-01" }) };

  await t.test("missing backend does not initialize or read local data, even with legacy local flags", async () => {
    assert.equal((await GET(req)).status, 503);
    assert.equal((await create()).status, 503);
    assert.equal((await getRecord(req, context)).status, 503);
    assert.equal((await PATCH(new NextRequest(url, { headers, method: "PATCH", body: "{}" }), context)).status, 503);
    assert.equal((await DELETE(req, context)).status, 503);
    assert.equal((await getAudio(req, context)).status, 503);
    assert.equal((await chat(new NextRequest("http://localhost/api/chat", { headers, method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "Fictional staff reminder" }] }) }))).status, 503);
    await assert.rejects(getAllTemplates(), StorageUnavailableError);
    await assert.rejects(createTemplate({ name: "Fictional template", fields: ["summary"] }), StorageUnavailableError);
    assert.throws(directDemoRead, StorageUnavailableError);
    assert.equal(fs.existsSync("data"), false);
  });
  await t.test("explicit demo initializes one isolated, labeled fictional example", async () => {
    fs.mkdirSync("data");
    fs.writeFileSync("data/recordings.json", JSON.stringify([{ id: "legacy-sentinel", title: "Never import legacy data" }]));
    process.env.NEXT_PUBLIC_DEMO_MODE = "true";
    const response = await GET(req);
    assert.equal(response.status, 200);
    const records = await response.json();
    assert.equal(records.length, 1);
    assert.match(records[0].title, /SYNTHETIC DEMO/);
    assert.equal(records[0].id, "demo-fictional-admin-01");
    assert.equal(records[0].patientName, undefined);
    assert.equal(records[0].report, undefined);
    assert.equal(fs.existsSync("data/demo/recordings.json"), true);
  });
  await t.test("deleting last record remains empty; create/read/delete flow works", async () => {
    assert.equal((await DELETE(req, context)).status, 200);
    assert.deepEqual(await (await GET(req)).json(), []);
    assert.deepEqual(JSON.parse(fs.readFileSync("data/demo/recordings.json", "utf8")), []);
    assert.equal((await getRecord(req, context)).status, 404);
    const result = await create();
    assert.equal(result.status, 201);
    const created = await result.json();
    const next = { params: Promise.resolve({ id: created.id }) };
    assert.equal((await getRecord(req, next)).status, 200);
    assert.equal((await DELETE(req, next)).status, 200);
    assert.deepEqual(await (await GET(req)).json(), []);
    assert.deepEqual(JSON.parse(fs.readFileSync("data/recordings.json", "utf8")), [{ id: "legacy-sentinel", title: "Never import legacy data" }]);
  });
  await t.test("production overrides the demo flag and leaves demo files unchanged", async () => {
    const snapshot = fs.readFileSync("data/demo/recordings.json", "utf8");
    process.env.PROD = "true";
    // Demo flag remains true; production must nevertheless reject fallback.
    assert.equal((await GET(req)).status, 503);
    assert.equal((await create()).status, 503);
    assert.throws(directDemoRead, StorageUnavailableError);
    assert.equal(fs.readFileSync("data/demo/recordings.json", "utf8"), snapshot);
    process.env.PROD = "false";
    // Next.js production runtime also overrides the public demo flag.
    const oldNodeEnv = process.env.NODE_ENV;
    Object.assign(process.env, { NODE_ENV: "production" });
    try {
      assert.equal((await GET(req)).status, 503);
    } finally {
      if (oldNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
      else Object.assign(process.env, { NODE_ENV: oldNodeEnv });
    }
    assert.equal(fs.readFileSync("data/demo/recordings.json", "utf8"), snapshot);
    process.env.PROD = "false";
    process.env.NEXT_PUBLIC_DEMO_MODE = "false";
    assert.equal((await GET(req)).status, 503);
    assert.equal(fs.readFileSync("data/demo/recordings.json", "utf8"), snapshot);
  });
  await t.test("corrupt demo store fails closed without replacing the file", async () => {
    process.env.NEXT_PUBLIC_DEMO_MODE = "true";
    fs.writeFileSync("data/demo/recordings.json", "invalid fixture file");
    assert.equal((await GET(req)).status, 503);
    assert.equal(fs.readFileSync("data/demo/recordings.json", "utf8"), "invalid fixture file");
  });
});
