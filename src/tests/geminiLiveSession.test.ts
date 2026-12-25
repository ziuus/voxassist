import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST as liveTokenRoute } from "../app/api/gemini/live-token/route";

describe("Gemini Live Session & Token Management", () => {
  process.env.PROD = "false";
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  it("returns demo payload when demo mode is active and no key is configured", async () => {
    process.env.NEXT_PUBLIC_DEMO_MODE = "true";
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const res = await liveTokenRoute(new NextRequest("http://localhost/api/gemini/live-token", { method: "POST" }));
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.demo, true);
    assert.equal(body.model, "gemini-3.5-transcribe-live");
  });

  it("denies anonymous non-demo live-token access before provider use", async () => {
    process.env.NEXT_PUBLIC_DEMO_MODE = "false";
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const res = await liveTokenRoute(new NextRequest("http://localhost/api/gemini/live-token", { method: "POST" }));
    assert.equal(res.status, 401);

    const body = await res.json();
    assert.ok(body.error.includes("Authentication required"));
  });

  it("never exposes the API key in client responses", async () => {
    process.env.NEXT_PUBLIC_DEMO_MODE = "true";
    const res = await liveTokenRoute(new NextRequest("http://localhost/api/gemini/live-token", { method: "POST" }));
    const body = await res.json();
    const bodyStr = JSON.stringify(body);

    assert.ok(!bodyStr.includes("AIzaSy"));
    assert.ok(!bodyStr.includes("sk-"));
  });
});
