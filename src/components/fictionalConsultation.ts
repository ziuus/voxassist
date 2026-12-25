/** Fixed, entirely fictional consultation. Local synthetic speech, no input or inference.
 * Timing comes from the 22,050 Hz source PCM (181,224 frames); MP3 decodes
 * to the same frame count. Do not replace with recordings or real patient data.
 */
export const duration = 181224 / 22050;
export const segments = [
  {
    "id": 1,
    "spoken": "This is a follow-up visit.",
    "field": "Visit type",
    "note": "Follow-up visit",
    "prefix": "This is a ",
    "core": "follow-up visit",
    "suffix": ".",
    "startFrame": 0,
    "endFrame": 29790,
    "start": 0.0,
    "end": 1.3510204081632653
  },
  {
    "id": 2,
    "spoken": "The patient reports a cough for three days.",
    "field": "Patient-reported concern",
    "note": "Cough for three days",
    "prefix": "The patient reports a ",
    "core": "cough for three days",
    "suffix": ".",
    "startFrame": 33318,
    "endFrame": 85548,
    "start": 1.5110204081632652,
    "end": 3.8797278911564628
  },
  {
    "id": 3,
    "spoken": "Vitals were not recorded.",
    "field": "Vitals",
    "note": "Not recorded",
    "prefix": "Vitals were ",
    "core": "not recorded",
    "suffix": ".",
    "startFrame": 89076,
    "endFrame": 122034,
    "start": 4.0397278911564625,
    "end": 5.534421768707483
  },
  {
    "id": 4,
    "spoken": "No medication change was documented.",
    "field": "Medication changes",
    "note": "No medication change was documented",
    "prefix": "",
    "core": "No medication change was documented",
    "suffix": ".",
    "startFrame": 125562,
    "endFrame": 181224,
    "start": 5.694421768707483,
    "end": 8.218775510204082
  }
] as const;
export const span = (segment: typeof segments[number]) =>
  `${segment.start.toFixed(2)}–${segment.end.toFixed(2)}s`;

export function reviewedDraft(reviewed: readonly boolean[]) {
  const selected = segments.filter((_, index) => reviewed[index]);
  return selected.length ? "Fictional draft — clinician review required\n" +
    selected.map(segment => `• ${segment.field}: ${segment.note} [${span(segment)}]`).join("\n") : "";
}
