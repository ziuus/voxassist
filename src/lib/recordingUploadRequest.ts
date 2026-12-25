import {
  MAX_RECORDING_REQUEST_BYTES, MAX_RECORDING_TEXT_BYTES, MAX_RECORDING_TRANSCRIPT_BYTES,
  UploadValidationError,
} from "./audioUpload";

export type RecordingUpload = {
  title: string;
  patientName?: string;
  doctorName?: string;
  medicalSpecialty?: string;
  transcript?: string;
  audio?: File;
};

export async function readRecordingUpload(request: Request): Promise<RecordingUpload> {
  const type = request.headers.get("content-type") || "";
  if (!/^multipart\/form-data\s*;/i.test(type) || type.length > 512) {
    throw new UploadValidationError(415, "Use multipart form data.");
  }
  const length = request.headers.get("content-length");
  if (length !== null) {
    if (!/^\d+$/.test(length)) throw new UploadValidationError(400, "Invalid request length.");
    if (Number(length) > MAX_RECORDING_REQUEST_BYTES) {
      throw new UploadValidationError(413, "Recording request is too large.");
    }
  }
  if (!request.body) throw new UploadValidationError(400, "Missing recording request body.");

  // Do not call unbounded request.formData(): stream up to our own hard limit,
  // then parse the bounded copy. This also covers absent/incorrect Content-Length.
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RECORDING_REQUEST_BYTES) {
        void reader.cancel().catch(() => {});
        throw new UploadValidationError(413, "Recording request is too large.");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof UploadValidationError) throw error;
    throw new UploadValidationError(400, "Unable to read recording request.");
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  let form: FormData;
  try {
    form = await new Response(bytes, { headers: { "content-type": type } }).formData();
  } catch {
    throw new UploadValidationError(400, "Invalid multipart recording request.");
  }
  const allowed = new Set(["title", "patientName", "doctorName", "medicalSpecialty", "transcript", "audio"]);
  const seen = new Set<string>();
  for (const [key] of form) {
    if (!allowed.has(key) || seen.has(key)) {
      throw new UploadValidationError(400, "Unsupported or duplicate recording field.");
    }
    seen.add(key);
  }
  const text = (key: string, max: number, multiline = false): string | undefined => {
    const raw = form.get(key);
    if (raw === null) return undefined;
    if (typeof raw !== "string" || Buffer.byteLength(raw, "utf8") > max ||
      (multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(raw)) {
      throw new UploadValidationError(400, "Invalid recording text field.");
    }
    return raw.trim() || undefined;
  };
  const audio = form.get("audio");
  if (audio !== null && !(audio instanceof File)) {
    throw new UploadValidationError(400, "Audio must be a file.");
  }
  const transcript = text("transcript", MAX_RECORDING_TRANSCRIPT_BYTES, true);
  if (!audio && !transcript) throw new UploadValidationError(400, "Audio or a transcript is required.");
  return {
    title: text("title", MAX_RECORDING_TEXT_BYTES) || "Untitled Recording",
    patientName: text("patientName", MAX_RECORDING_TEXT_BYTES),
    doctorName: text("doctorName", MAX_RECORDING_TEXT_BYTES),
    medicalSpecialty: text("medicalSpecialty", MAX_RECORDING_TEXT_BYTES),
    transcript,
    ...(audio ? { audio } : {}),
  };
}
