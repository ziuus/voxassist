export const MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_RECORDING_REQUEST_BYTES = MAX_AUDIO_UPLOAD_BYTES + 128 * 1024;
export const MAX_RECORDING_TRANSCRIPT_BYTES = 64 * 1024;
export const MAX_RECORDING_TEXT_BYTES = 240;

export class UploadValidationError extends Error {
  constructor(public readonly status: 400 | 413 | 415, message: string) {
    super(message);
    this.name = "UploadValidationError";
  }
}

type AudioFormat = {
  extension: ".wav" | ".mp3" | ".ogg" | ".flac" | ".webm" | ".m4a";
  contentType: string;
  signature: (bytes: Buffer) => boolean;
};

const ascii = (bytes: Buffer, offset: number, text: string) =>
  bytes.subarray(offset, offset + text.length).equals(Buffer.from(text, "latin1"));

function wav(bytes: Buffer): boolean {
  if (bytes.length < 44 || !ascii(bytes, 0, "RIFF") || !ascii(bytes, 8, "WAVE")) return false;
  const end = bytes.readUInt32LE(4) + 8;
  if (end > bytes.length || end < 44) return false;
  let format = false;
  let data = false;
  for (let i = 12; i + 8 <= end;) {
    const size = bytes.readUInt32LE(i + 4);
    if (i + 8 + size > end) return false;
    if (ascii(bytes, i, "fmt ") && size >= 16) {
      const codec = bytes.readUInt16LE(i + 8);
      format = codec === 1 || codec === 3 || codec === 0xfffe;
    }
    if (ascii(bytes, i, "data") && size > 0) data = true;
    i += 8 + size + (size % 2);
  }
  return format && data;
}

function mp3(bytes: Buffer): boolean {
  let offset = 0;
  if (bytes.length >= 10 && ascii(bytes, 0, "ID3")) {
    if (bytes[3] < 2 || bytes[3] > 4) return false;
    const size = [...bytes.subarray(6, 10)];
    if (size.some((value) => value > 127)) return false;
    offset = 10 + size.reduce((n, value) => (n << 7) | value, 0);
    if (bytes[3] === 4 && (bytes[5] & 0x10)) offset += 10;
  }
  return bytes.length > offset + 4 &&
    bytes[offset] === 0xff && (bytes[offset + 1] & 0xe0) === 0xe0 &&
    (bytes[offset + 1] & 0x18) !== 0x08 && (bytes[offset + 1] & 0x06) !== 0 &&
    (bytes[offset + 2] & 0xf0) !== 0 && (bytes[offset + 2] & 0xf0) !== 0xf0 &&
    (bytes[offset + 2] & 0x0c) !== 0x0c;
}

function ogg(bytes: Buffer): boolean {
  if (bytes.length < 28 || !ascii(bytes, 0, "OggS") || bytes[4] !== 0) return false;
  const segments = bytes[26];
  const start = 27 + segments;
  if (!segments || start >= bytes.length) return false;
  const pageLength = [...bytes.subarray(27, start)].reduce((a, b) => a + b, 0);
  if (start + pageLength > bytes.length) return false;
  return ascii(bytes, start, "OpusHead") || ascii(bytes, start, "\x01vorbis");
}

function flac(bytes: Buffer): boolean {
  return bytes.length > 42 && ascii(bytes, 0, "fLaC") &&
    (bytes[4] & 0x7f) === 0 && bytes.readUIntBE(5, 3) === 34;
}

function webm(bytes: Buffer): boolean {
  if (bytes.length < 16 || !bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return false;
  const header = bytes.subarray(0, Math.min(bytes.length, 256 * 1024));
  return header.includes(Buffer.from("webm")) &&
    (header.includes(Buffer.from("A_OPUS")) || header.includes(Buffer.from("A_VORBIS"))) &&
    !header.includes(Buffer.from("V_VP8")) && !header.includes(Buffer.from("V_VP9")) &&
    !header.includes(Buffer.from("V_AV1"));
}

type Box = { type: string; start: number; end: number };
function boxes(bytes: Buffer, start: number, end: number): Box[] | null {
  const out: Box[] = [];
  // Bound work even if a malicious file consists of thousands of tiny boxes.
  for (let i = start; i < end;) {
    if (end - i < 8 || out.length >= 4096) return null;
    let size = bytes.readUInt32BE(i);
    const type = bytes.toString("latin1", i + 4, i + 8);
    let header = 8;
    if (size === 0) size = end - i;
    else if (size === 1) {
      if (end - i < 16) return null;
      const n = bytes.readBigUInt64BE(i + 8);
      if (n > BigInt(end - i)) return null;
      size = Number(n);
      header = 16;
    }
    if (size < header || i + size > end) return null;
    out.push({ type, start: i + header, end: i + size });
    i += size;
  }
  return out;
}

function mp4(bytes: Buffer): boolean {
  const root = boxes(bytes, 0, bytes.length);
  if (!root || !root.some((box) => box.type === "ftyp" && box.end - box.start >= 8) ||
    !root.some((box) => box.type === "mdat" && box.end > box.start)) return false;
  const movie = root.find((box) => box.type === "moov");
  if (!movie) return false;
  const tracks = boxes(bytes, movie.start, movie.end);
  if (!tracks) return false;
  let audio = false;
  for (const track of tracks.filter((box) => box.type === "trak")) {
    const trackBoxes = boxes(bytes, track.start, track.end);
    const media = trackBoxes?.find((box) => box.type === "mdia");
    if (!media) return false;
    const mediaBoxes = boxes(bytes, media.start, media.end);
    const handler = mediaBoxes?.find((box) => box.type === "hdlr");
    if (!handler || handler.end - handler.start < 12) return false;
    const type = bytes.toString("latin1", handler.start + 8, handler.start + 12);
    if (type === "vide") return false;
    if (type === "soun") audio = true;
  }
  return audio;
}

const formats: AudioFormat[] = [
  { extension: ".wav", contentType: "audio/wav", signature: wav },
  { extension: ".mp3", contentType: "audio/mpeg", signature: mp3 },
  { extension: ".ogg", contentType: "audio/ogg", signature: ogg },
  { extension: ".flac", contentType: "audio/flac", signature: flac },
  { extension: ".webm", contentType: "audio/webm", signature: webm },
  { extension: ".m4a", contentType: "audio/mp4", signature: mp4 },
];

const aliases: Record<string, string> = {
  "audio/x-wav": "audio/wav", "audio/wave": "audio/wav", "audio/vnd.wave": "audio/wav",
  "audio/mp3": "audio/mpeg", "audio/x-flac": "audio/flac",
  "audio/m4a": "audio/mp4", "audio/x-m4a": "audio/mp4",
};

export function canonicalAudioMime(key: string): string | undefined {
  const extension = key.slice(key.lastIndexOf("."));
  // Older canonical audio/mp4 extension remains playable if owner key is valid.
  if (extension === ".mp4") return "audio/mp4";
  return formats.find((format) => format.extension === extension)?.contentType;
}

/** Signature checks are a conservative container gate, NOT full codec validation. */
export async function validateAudioFile(file: File): Promise<{ bytes: Buffer; extension: string; contentType: string }> {
  if (!(file instanceof File)) throw new UploadValidationError(400, "Audio must be a file.");
  if (file.size === 0) throw new UploadValidationError(400, "Audio file is empty.");
  if (file.size > MAX_AUDIO_UPLOAD_BYTES) throw new UploadValidationError(413, "Audio must be at most 10 MiB.");
  const mime = file.type.split(";")[0].trim().toLowerCase();
  const canonical = aliases[mime] || mime;
  const format = formats.find((candidate) => candidate.contentType === canonical);
  if (!format) throw new UploadValidationError(415, "Unsupported audio content type.");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length !== file.size || bytes.length > MAX_AUDIO_UPLOAD_BYTES || !format.signature(bytes)) {
    throw new UploadValidationError(415, "Audio content does not match its declared format.");
  }
  return { bytes, extension: format.extension, contentType: format.contentType };
}
