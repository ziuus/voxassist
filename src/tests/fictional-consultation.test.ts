import test from "node:test";
import assert from "node:assert/strict";
import { duration, reviewedDraft, segments } from "../components/fictionalConsultation";
import { fictionalAudio } from "../components/fictionalConsultationAudio";

test("fixed fictional source intervals and words match exactly; missing fields remain missing", () => {
  assert.equal(duration, 181224 / 22050);
  assert.equal(segments.length, 4);
  for (const [i, s] of segments.entries()) {
    assert.equal(s.prefix + s.core + s.suffix, s.spoken);
    assert.equal(s.start, s.startFrame / 22050);
    assert.equal(s.end, s.endFrame / 22050);
    assert.ok(s.start >= (i ? segments[i-1].end : 0));
    assert.ok(s.end > s.start && s.end <= duration);
    assert.equal(s.note.toLowerCase(), s.core.toLowerCase());
  }
  assert.equal(segments[2].note, "Not recorded");
  assert.equal(segments[3].note, "No medication change was documented");
  assert.match(fictionalAudio, /^data:audio\/mpeg;base64,[A-Za-z0-9+/=]+$/);
  assert.equal(Buffer.from(fictionalAudio.split(",")[1], "base64").length, 49911);
});

test("reviewed draft only includes explicit selected fields, retains provenance and can clear", () => {
  assert.equal(reviewedDraft([false, false, false, false]), "");
  assert.equal(reviewedDraft([false, true, true, false]), "Fictional draft — clinician review required\n• Patient-reported concern: Cough for three days [1.51–3.88s]\n• Vitals: Not recorded [4.04–5.53s]");
  assert.equal(reviewedDraft([false, false, false, true]), "Fictional draft — clinician review required\n• Medication changes: No medication change was documented [5.69–8.22s]");
});
