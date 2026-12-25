import test from "node:test";
import assert from "node:assert/strict";
import { runChatProvider, type ChatProviderAdapters, type ChatProviderConfig } from "../lib/chatProvider";
import { DEFAULT_GOOGLE_MODEL, isRetiredGoogleModel } from "../lib/googleModel";

const base: ChatProviderConfig = {
  demoMode: false, googleConfigured: true, openaiConfigured: true,
};
const prompt = "Fictional request to summarize a staff meeting.";

test("explicit chat provider configuration and degraded state", async (t) => {
  let calls: { vendor: string; model: string; prompt: string }[] = [];
  const mockAdapters = (
    response: string | undefined = "Fictional administrative answer",
    error?: Error
  ): ChatProviderAdapters => ({
    gemini: async (model, text) => {
      calls.push({ vendor: "gemini", model, prompt: text });
      if (error) throw error;
      return response;
    },
    openai: async (model, text) => {
      calls.push({ vendor: "openai", model, prompt: text });
      if (error) throw error;
      return response;
    },
    groq: async (model, text) => {
      calls.push({ vendor: "groq", model, prompt: text });
      if (error) throw error;
      return response;
    },
  });

  await t.test("Google replacement default and GOOGLE_MODEL override are honored", async () => {
    calls = [];
    const result = await runChatProvider(base, prompt, mockAdapters());
    assert.equal(result.status, "success");
    assert.equal(DEFAULT_GOOGLE_MODEL, "gemini-3.6-flash");
    assert.deepEqual(calls, [{ vendor: "gemini", model: DEFAULT_GOOGLE_MODEL, prompt }]);
    calls = [];
    const override = await runChatProvider({ ...base, googleModel: "  gemini-3.8-flash  " }, prompt, mockAdapters());
    assert.equal(override.status, "success");
    assert.deepEqual(calls, [{ vendor: "gemini", model: "gemini-3.8-flash", prompt }]);
  });
  await t.test("retired explicit configuration is refused without substituting models/vendors", async () => {
    calls = [];
    assert.equal(isRetiredGoogleModel("models/gemini-2.0-flash-001"), true);
    const result = await runChatProvider({ ...base, googleModel: "gemini-2.0-flash" }, prompt, mockAdapters());
    assert.deepEqual(result, { status: "degraded", requestedProvider: "google", reason: "model_retired", model: "gemini-2.0-flash" });
    assert.deepEqual(calls, []);
  });
  await t.test("only the explicitly selected OpenAI/Groq provider receives input", async () => {
    calls = [];
    await runChatProvider({ ...base, requestedProvider: "openai", openaiModel: "custom-openai-model" }, prompt, mockAdapters());
    await runChatProvider({ ...base, requestedProvider: " groq ", groqModel: "custom-groq-model" }, prompt, mockAdapters());
    assert.deepEqual(calls, [{ vendor: "openai", model: "custom-openai-model", prompt }, { vendor: "groq", model: "custom-groq-model", prompt }]);
  });
  await t.test("missing selected provider or unsupported provider never uses other installed keys", async () => {
    calls = [];
    assert.deepEqual(await runChatProvider({ ...base, googleConfigured: false }, prompt, mockAdapters()), {
      status: "degraded", requestedProvider: "google", reason: "provider_not_configured", model: DEFAULT_GOOGLE_MODEL,
    });
    const groq = await runChatProvider({ ...base, requestedProvider: "groq" }, prompt, mockAdapters());
    assert.equal(groq.status, "degraded");
    const unknown = await runChatProvider({ ...base, requestedProvider: "unknown-vendor" }, prompt, mockAdapters());
    assert.equal(unknown.status, "degraded");
    const local = await runChatProvider({ ...base, requestedProvider: "ollama" }, prompt, mockAdapters());
    assert.equal(local.status, "degraded");
    assert.deepEqual(calls, []);
  });
  await t.test("provider failure or empty result explicitly degrades without cross-vendor retry", async () => {
    calls = [];
    const failure = await runChatProvider(base, prompt, mockAdapters("unused", new Error("provider error with secret-like internal details")));
    assert.deepEqual(failure, { status: "degraded", requestedProvider: "google", reason: "provider_error", model: DEFAULT_GOOGLE_MODEL });
    assert.equal(JSON.stringify(failure).includes("secret-like"), false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].vendor, "gemini");
    calls = [];
    const empty = await runChatProvider({ ...base, requestedProvider: "openai" }, prompt, mockAdapters("   "));
    assert.deepEqual(empty, { status: "degraded", requestedProvider: "openai", reason: "empty_response", model: "gpt-4o-mini" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].vendor, "openai");
  });
  await t.test("synthetic demo bypasses every external adapter even when configured", async () => {
    calls = [];
    assert.deepEqual(await runChatProvider({ ...base, demoMode: true }, prompt, mockAdapters()), { status: "local", reason: "synthetic_demo" });
    assert.deepEqual(calls, []);
  });
});
