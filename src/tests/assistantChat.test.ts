import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {
  extractClinicalIntent,
  synthesizeLocalClinicalResponse,
  executeChatTurn,
} from "../lib/assistant";
import { Recording } from "../lib/types";

const previousDirectory = process.cwd();
const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "voxassist-test-"));
process.chdir(fixtureDirectory);
process.env.PROD = "false";
process.env.NEXT_PUBLIC_DEMO_MODE = "true";
for (const name of ["GOOGLE_API_KEY", "GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "OPENAI_API_KEY"]) {
  delete process.env[name];
}
test.after(() => {
  process.chdir(previousDirectory);
  fs.rmSync(fixtureDirectory, { recursive: true, force: true });
});

test("AI Assistant & Clinical Intelligence", async (t) => {
  await t.test("extractClinicalIntent correctly identifies entities and queries", () => {
    const res1 = extractClinicalIntent("Summarize Priya Sharma's latest visit");
    assert.equal(res1.patientName, "Priya Sharma");
    assert.ok(res1.searchKeywords?.includes("visit"));

    const res2 = extractClinicalIntent("What are the headache symptoms and blood pressure?");
    assert.ok(res2.searchKeywords?.includes("headache"));
    assert.ok(res2.searchKeywords?.includes("symptoms"));
    assert.ok(res2.searchKeywords?.includes("blood"));
    assert.ok(res2.searchKeywords?.includes("pressure"));

    const res3 = extractClinicalIntent("Hello Dr Vox, what can you do?");
    assert.equal(res3.isGeneralInquiry, true);
  });

  await t.test("synthesizeLocalClinicalResponse handles empty recordings gracefully", () => {
    const result = synthesizeLocalClinicalResponse("unknown patient", []);
    assert.ok(result.content.includes("did not find any consultations"));
    assert.equal(result.sources.length, 0);
  });

  await t.test("synthesizeLocalClinicalResponse formats structured clinical summary", () => {
    const mockRecording: Recording = {
      id: "rec_123",
      title: "Consultation — Headache & Dizziness",
      patientName: "Priya Sharma",
      doctorName: "Dr. Mehta",
      date: "2025-05-10",
      status: "completed",
      createdAt: "2025-05-10T10:00:00Z",
      updatedAt: "2025-05-10T10:00:00Z",
      report: {
        date: "2025-05-10",
        chiefComplaint: "Morning headaches for one week",
        symptoms: ["Headache", "Dizziness"],
        diagnosis: "Orthostatic hypotension (I95.1)",
        treatmentPlan: "Hydration and BP monitoring",
        medications: ["Electrolytes orally"],
        billingCodes: {
          icd10: [{ code: "I95.1", description: "Orthostatic hypotension" }],
          cpt: [{ code: "99213", description: "Office visit" }],
        },
      },
    };

    const result = synthesizeLocalClinicalResponse("Priya Sharma", [mockRecording]);
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].id, "rec_123");
    assert.ok(result.content.includes("Priya Sharma"));
    assert.ok(result.content.includes("Dr. Mehta"));
    assert.ok(result.content.includes("Morning headaches"));
    assert.ok(result.content.includes("Orthostatic hypotension"));
    assert.ok(result.content.includes("Hydration and BP monitoring"));
    assert.ok(result.content.includes("I95.1"));
  });

  await t.test("executeChatTurn returns structured response without throwing", async () => {
    const chatResponse = await executeChatTurn([
      { role: "user", content: "What were Priya Sharma's diagnoses and complaints?" },
    ]);

    assert.equal(chatResponse.role, "assistant");
    assert.ok(chatResponse.content.length > 0);
    assert.ok(Array.isArray(chatResponse.sources));
    assert.equal(chatResponse.provider, "local-deterministic");
    assert.equal(chatResponse.providerStatus, "local");
  });
  await t.test("synthetic demo never invokes a provider even when keys are configured", async (sub) => {
    process.env.GOOGLE_API_KEY = "synthetic-key-not-real";
    process.env.OPENAI_API_KEY = "synthetic-key-not-real";
    const fetchMock = sub.mock.method(globalThis, "fetch", async () => {
      assert.fail("no network permitted in the synthetic demo");
    });
    const response = await executeChatTurn([{ role: "user", content: "Summarize fictional staff handover" }]);
    assert.equal(response.providerStatus, "local");
    assert.equal(response.provider, "local-deterministic");
    assert.equal(fetchMock.mock.callCount(), 0);
    delete process.env.GOOGLE_API_KEY;
    delete process.env.OPENAI_API_KEY;
  });
});
