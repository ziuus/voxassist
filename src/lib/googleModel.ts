// Google Gemini API deprecations, checked 2026-12-25:
// https://ai.google.dev/gemini-api/docs/deprecations#gemini-2.0-models
// Gemini 2.0 Flash shut down 2026-06-01; Google recommends Gemini 3.6 Flash.
export const DEFAULT_GOOGLE_MODEL = "gemini-3.6-flash";

export function isRetiredGoogleModel(model: string): boolean {
  return /^gemini-2\.0-flash(?:-|$)/i.test(model.replace(/^models\//i, ""));
}

export function resolveGoogleModel(value?: string): string {
  return value?.trim() || DEFAULT_GOOGLE_MODEL;
}
