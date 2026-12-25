import { StorageUnavailableError } from "./storageSafety";
import { Recording } from "./types";
import { searchRecordings, getAllRecordings } from "./storage";
import { getRuntimeConfig } from "./env";
import { getGoogleClient } from "./openai";
import OpenAI from "openai";
import { runChatProvider, type ChatDegradation } from "./chatProvider";

export interface AssistantSource {
  id: string;
  title: string;
  patientName?: string;
  date?: string;
}

export interface AssistantResponse {
  role: "assistant";
  content: string;
  sources: AssistantSource[];
  provider: "gemini" | "openai" | "groq" | "local-deterministic";
  providerStatus: "success" | "local" | "degraded";
  requestedProvider?: string;
  model?: string;
  degradationReason?: ChatDegradation;
}

/**
 * Extract clinical keywords and entity names from natural language user query
 */
export function extractClinicalIntent(query: string): {
  patientName?: string;
  searchKeywords?: string;
  isGeneralInquiry: boolean;
} {
  const normalized = query.trim().toLowerCase();

  // Common clinical greeting or general questions
  const generalPatterns = [
    /^(hi|hello|hey|greetings|good\s+(morning|afternoon|evening))/i,
    /^(who\s+are\s+you|what\s+can\s+you\s+do|help)/i,
    /^(what\s+is\s+icd|what\s+is\s+cpt|explain\s+billing)/i,
  ];

  const isGeneral = generalPatterns.some((pattern) => pattern.test(normalized));

  // Detect common patient name patterns (e.g., "Priya Sharma", "patient John Doe", "Priya's")
  let patientName: string | undefined;

  // Check for possessive: e.g. "Priya Sharma's" or "Priya's"
  const possessiveMatch = query.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)(?:'s|’s)\b/);
  // Check for explicit markers: e.g. "patient John Doe", "for Jane Smith"
  const markerMatch = query.match(/(?:patient|for|about|with|regarding)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);

  const candidateMatch = possessiveMatch || markerMatch;

  const excluded = new Set([
    "Dr", "Doctor", "Medical", "Consultation", "Report", "Assessment", "Diagnosis",
    "Follow", "Patient", "Summarize", "Show", "Find", "List", "Tell", "Explain",
    "Review", "Check", "Clinical", "What", "When", "Where", "How", "Why",
    "Hello", "Hi", "Hey", "Greetings", "Good"
  ]);

  if (candidateMatch && candidateMatch[1]) {
    const candidate = candidateMatch[1].trim();
    const firstWord = candidate.split(" ")[0];
    if (!excluded.has(firstWord)) {
      patientName = candidate;
    }
  }

  // Fallback to two capitalized words not starting with excluded verbs
  if (!patientName) {
    const twoWordMatches = query.match(/\b([A-Z][a-z]+\s+[A-Z][a-z]+)\b/g);
    if (twoWordMatches) {
      for (const m of twoWordMatches) {
        const first = m.split(" ")[0];
        if (!excluded.has(first)) {
          patientName = m.trim();
          break;
        }
      }
    }
  }


  // Filter stop words to find salient medical search keywords
  const stopWords = new Set([
    "a", "an", "the", "in", "on", "at", "for", "of", "and", "or", "is", "was",
    "are", "were", "what", "how", "why", "when", "where", "who", "whom", "which",
    "tell", "me", "show", "summarize", "find", "get", "give", "any", "all", "about",
    "patient", "consultation", "record", "notes"
  ]);

  const words = normalized
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  const searchKeywords = words.slice(0, 5).join(" ");

  return {
    patientName,
    searchKeywords: searchKeywords || undefined,
    isGeneralInquiry: isGeneral && !patientName,
  };
}

/**
 * Pure deterministic synthesis when LLM is offline, unconfigured, or erroring
 */
export function synthesizeLocalClinicalResponse(
  query: string,
  recordings: Recording[]
): { content: string; sources: AssistantSource[] } {
  const sources: AssistantSource[] = recordings.map((r) => ({
    id: r.id,
    title: r.title,
    patientName: r.patientName,
    date: r.date,
  }));

  if (recordings.length === 0) {
    const generalTips =
      "### Dr. Vox Clinical Assistant\n\n" +
      "I searched your indexed medical records but did not find any consultations matching your query.\n\n" +
      "**Available Quick Inquiries:**\n" +
      "- **Patient History**: *\"Summarize Priya Sharma's consultations\"*\n" +
      "- **Clinical Findings**: *\"What were the findings regarding headache or dizziness?\"*\n" +
      "- **Prescription Review**: *\"Show medications prescribed in recent visits\"*\n" +
      "- **Billing & Coding**: *\"What ICD-10 and CPT codes were assigned?\"*\n\n" +
      "*Tip: You can record or upload a new patient audio consultation to index it immediately.*";
    return { content: generalTips, sources: [] };
  }

  // Build clean clinical synthesis from the matching recordings
  const sections: string[] = [];
  sections.push(`### Clinical Synthesis for: *"${query}"*\n`);
  sections.push(
    `Found **${recordings.length}** relevant consultation encounter${recordings.length > 1 ? "s" : ""}:\n`
  );

  recordings.forEach((rec, idx) => {
    const dateFormatted = rec.date ? new Date(rec.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Undated";
    const patient = rec.patientName || "Unspecified Patient";
    const doctor = rec.doctorName || "Attending Physician";

    sections.push(`#### ${idx + 1}. ${rec.title} (${dateFormatted})`);
    sections.push(`- **Patient:** ${patient} | **Physician:** ${doctor}`);

    if (rec.report) {
      const rep = rec.report;
      if (rep.chiefComplaint) {
        sections.push(`- **Chief Complaint:** ${rep.chiefComplaint}`);
      }
      if (rep.symptoms && rep.symptoms.length > 0) {
        sections.push(`- **Reported Symptoms:** ${rep.symptoms.join(", ")}`);
      }
      if (rep.diagnosis) {
        sections.push(`- **Primary Diagnosis:** ${rep.diagnosis}`);
      }
      if (rep.treatmentPlan) {
        sections.push(`- **Treatment Plan:** ${rep.treatmentPlan}`);
      }
      if (rep.medications && rep.medications.length > 0) {
        sections.push(`- **Medications:** ${rep.medications.join("; ")}`);
      }
      if (rep.billingCodes) {
        const icd = rep.billingCodes.icd10?.map((c) => `${c.code} (${c.description})`).join(", ");
        const cpt = rep.billingCodes.cpt?.map((c) => `${c.code} (${c.description})`).join(", ");
        if (icd || cpt) {
          sections.push(`- **Billing Codes:** ${[icd ? `ICD: ${icd}` : "", cpt ? `CPT: ${cpt}` : ""].filter(Boolean).join(" | ")}`);
        }
      }
    } else if (rec.transcript) {
      const snippet = rec.transcript.slice(0, 280).replace(/\n/g, " ");
      sections.push(`- **Transcript Excerpt:** "${snippet}..."`);
    }

    sections.push("");
  });

  sections.push(
    "> **Clinical Note:** Synthesized from verified medical consultation records. Review full encounters before making diagnostic or prescribing decisions."
  );

  return { content: sections.join("\n"), sources };
}

/**
 * Execute chat request with AI model and fallback
 */
export async function executeChatTurn(messages: { role: string; content: string }[]): Promise<AssistantResponse> {
  if (!messages || messages.length === 0) {
    throw new Error("No chat messages provided");
  }

  const lastMessage = messages[messages.length - 1].content.trim();
  const intent = extractClinicalIntent(lastMessage);
  const config = getRuntimeConfig();

  // Step 1: Query relevant medical recordings
  let recordings: Recording[] = [];
  try {
    recordings = await searchRecordings({
      patientName: intent.patientName,
      query: intent.searchKeywords,
      limit: 4,
    });

    // If specific search yielded no results and intent was not general, attempt broad fallback
    if (recordings.length === 0 && !intent.isGeneralInquiry) {
      const all = await getAllRecordings();
      if (intent.patientName) {
        recordings = all.filter((r) =>
          r.patientName?.toLowerCase().includes(intent.patientName!.toLowerCase())
        );
      }
      if (recordings.length === 0 && intent.searchKeywords) {
        const terms = intent.searchKeywords.split(" ");
        recordings = all.filter((r) =>
          terms.some(
            (t) =>
              r.title?.toLowerCase().includes(t) ||
              r.transcript?.toLowerCase().includes(t) ||
              JSON.stringify(r.report || {}).toLowerCase().includes(t)
          )
        );
      }
    }
  } catch {
    // Do not hide unavailable storage by synthesizing an answer from unrelated local records.
    throw new StorageUnavailableError();
  }

  const sources: AssistantSource[] = recordings.map((r) => ({
    id: r.id,
    title: r.title,
    patientName: r.patientName,
    date: r.date,
  }));

  // This path remains disabled in normal-mode routes until ownership and provider
  // policy are independently verified. Demo always uses deterministic local notes.
  const contextText = recordings.map((r) => `[Encounter: ${r.title}]
Date: ${r.date}
Transcript: ${r.transcript?.slice(0, 600) || "N/A"}
Report: ${JSON.stringify(r.report || {})}`).join("\n---\n");
  const prompt = `Experimental administrative note retrieval only. Summarize only facts explicitly present in the fictional notes. Never make diagnoses, treatment recommendations or billing decisions.
Notes:
${contextText || "[No matching notes]"}
Question:
${lastMessage}`;

  const openAiCompatible = async (provider: "openai" | "groq", model: string, text: string) => {
    // Pin the selected vendor's endpoint; do not reuse a client cached for another provider.
    const client = new OpenAI({
      apiKey: config.openaiApiKey,
      baseURL: provider === "groq" ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1",
    });
    const completion = await client.chat.completions.create({
      model,
      messages: [{ role: "user", content: text }],
    });
    return completion.choices[0]?.message?.content;
  };
  const result = await runChatProvider({
    demoMode: config.demoMode,
    requestedProvider: process.env.AI_PROVIDER,
    googleConfigured: Boolean(config.googleApiKey),
    openaiConfigured: Boolean(config.openaiApiKey),
    googleModel: process.env.GOOGLE_MODEL,
    openaiModel: process.env.OPENAI_MODEL,
    groqModel: process.env.GROQ_MODEL,
  }, prompt, {
    gemini: async (model, text) => {
      const response = await getGoogleClient().getGenerativeModel({ model }).generateContent(text);
      return response.response.text();
    },
    openai: (model, text) => openAiCompatible("openai", model, text),
    groq: (model, text) => openAiCompatible("groq", model, text),
  });

  if (result.status === "success") {
    return {
      role: "assistant", content: result.text, sources, provider: result.provider,
      model: result.model, providerStatus: "success",
    };
  }

  // Step 3: Pure Deterministic Local Synthesis
  const localResult = synthesizeLocalClinicalResponse(lastMessage, recordings);
  return {
    role: "assistant",
    content: result.status === "degraded"
      ? "External provider unavailable. Showing only a deterministic local summary; no external AI answer was generated.\n\n" + localResult.content
      : localResult.content,
    sources: localResult.sources,
    provider: "local-deterministic",
    providerStatus: result.status,
    ...(result.status === "degraded" ? { requestedProvider: result.requestedProvider, model: result.model, degradationReason: result.reason } : {}),
  };
}
