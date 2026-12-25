import { resolveGoogleModel, isRetiredGoogleModel } from "./googleModel";

export type ExternalChatProvider = "gemini" | "openai" | "groq";
export type ChatDegradation =
  | "provider_not_configured"
  | "provider_not_supported"
  | "model_retired"
  | "provider_error"
  | "empty_response";

export type ChatProviderResult =
  | { status: "local"; reason: "synthetic_demo" }
  | { status: "success"; provider: ExternalChatProvider; model: string; text: string }
  | { status: "degraded"; requestedProvider: string; reason: ChatDegradation; model?: string };

export type ChatProviderConfig = {
  demoMode: boolean;
  requestedProvider?: string;
  googleConfigured: boolean;
  openaiConfigured: boolean;
  googleModel?: string;
  openaiModel?: string;
  groqModel?: string;
};

export type ChatProviderAdapters = {
  gemini: (model: string, prompt: string) => Promise<string | null | undefined>;
  openai: (model: string, prompt: string) => Promise<string | null | undefined>;
  groq: (model: string, prompt: string) => Promise<string | null | undefined>;
};

/**
 * Select exactly one configured provider. Do not try another vendor on any error,
 * including missing key/model, retirement, rate limits, or an empty answer.
 */
export async function runChatProvider(
  config: ChatProviderConfig,
  prompt: string,
  adapters: ChatProviderAdapters
): Promise<ChatProviderResult> {
  if (config.demoMode) return { status: "local", reason: "synthetic_demo" };

  const requested = config.requestedProvider?.trim().toLowerCase() || "google";
  const degraded = (reason: ChatDegradation, model?: string): ChatProviderResult =>
    ({ status: "degraded", requestedProvider: requested, reason, model });
  let selected: ExternalChatProvider;
  let model: string;

  if (requested === "google") {
    selected = "gemini";
    model = resolveGoogleModel(config.googleModel);
    if (isRetiredGoogleModel(model)) return degraded("model_retired", model);
    if (!config.googleConfigured) return degraded("provider_not_configured", model);
  } else if (requested === "openai") {
    selected = "openai";
    model = config.openaiModel?.trim() || "gpt-4o-mini";
    if (!config.openaiConfigured) return degraded("provider_not_configured", model);
  } else if (requested === "groq") {
    selected = "groq";
    // An OpenAI model name is not automatically a Groq model.
    model = config.groqModel?.trim() || "";
    if (!config.openaiConfigured || !model) return degraded("provider_not_configured", model || undefined);
  } else {
    return degraded("provider_not_supported");
  }

  try {
    const text = (await adapters[selected](model, prompt))?.trim();
    if (!text) return degraded("empty_response", model);
    return { status: "success", provider: selected, model, text };
  } catch {
    // Do not expose provider error bodies, which may contain prompts, identifiers or keys.
    return degraded("provider_error", model);
  }
}
