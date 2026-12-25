import { StorageUnavailableError } from "./storageSafety";
import { Recording } from "./types";
import { searchRecordings, getAllRecordings } from "./storage";
import { getRuntimeConfig } from "./env";
import { getGoogleClient, getOpenAIClient, extractJsonObject } from "./openai";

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

  // Step 2: Try LLM Synthesis if configured
  if (!config.demoMode && config.googleApiKey) {
    try {
      const client = getGoogleClient();
      const model = client.getGenerativeModel({ model: "gemini-2.0-flash" });

      const contextText = recordings.map((r) => `
[Encounter: ${r.title}]
Date: ${r.date}
Patient: ${r.patientName || "Unknown"}
Transcript: ${r.transcript?.slice(0, 600) || "N/A"}
Report: ${JSON.stringify(r.report || {})}
`).join("\n---\n");

      const prompt = `You are Dr. Vox, a clinical AI assistant and medical records retrieval specialist.
Analyze the user's question and use the provided patient records context to respond clearly, professionally, and concisely in clinical format.
If the information is not in the records, state that clearly and offer relevant clinical guidance.

Clinical Context:
${contextText || "[No specific records match the query]"}

User Query:
${lastMessage}

Clinical Response:`;

      const result = await model.generateContent(prompt);
      const text = result.response.text();
      if (text && text.trim()) {
        return {
          role: "assistant",
          content: text.trim(),
          sources,
          provider: "gemini",
        };
      }
    } catch (geminiError: any) {
      console.warn("[executeChatTurn] Gemini API failed, falling back to local synthesis:", geminiError?.message || geminiError);
    }
  } else if (!config.demoMode && config.openaiApiKey) {
    try {
      const client = getOpenAIClient();
      const contextText = recordings.map((r) => `
[Encounter: ${r.title}]
Date: ${r.date}
Patient: ${r.patientName || "Unknown"}
Transcript: ${r.transcript?.slice(0, 600) || "N/A"}
Report: ${JSON.stringify(r.report || {})}
`).join("\n---\n");

      const completion = await client.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: "You are Dr. Vox, a clinical AI assistant. Answer queries using the provided records context in concise clinical markdown.",
          },
          {
            role: "user",
            content: `Context:\n${contextText}\n\nQuery:\n${lastMessage}`,
          },
        ],
        temperature: 0.2,
      });

      const text = completion.choices[0]?.message?.content;
      if (text && text.trim()) {
        return {
          role: "assistant",
          content: text.trim(),
          sources,
          provider: "openai",
        };
      }
    } catch (openAiError: any) {
      console.warn("[executeChatTurn] OpenAI API failed, falling back to local synthesis:", openAiError?.message || openAiError);
    }
  }

  // Step 3: Pure Deterministic Local Synthesis
  const localResult = synthesizeLocalClinicalResponse(lastMessage, recordings);
  return {
    role: "assistant",
    content: localResult.content,
    sources: localResult.sources,
    provider: "local-deterministic",
  };
}
