import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syntheticWav } from "./audioFixture";
import { validateAudioFile, UploadValidationError, MAX_AUDIO_UPLOAD_BYTES, MAX_RECORDING_REQUEST_BYTES } from "../lib/audioUpload";
import { readRecordingUpload } from "../lib/recordingUploadRequest";
import { saveAudioFile } from "../lib/audioStorage";

function fixture(data: Buffer, type: string, name = "../../untrusted.html") {
  return new File([new Uint8Array(data)], name, { type });
}
function box(name: string, payload: Buffer): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeUInt32BE(payload.length + 8);
  bytes.write(name, 4);
  return Buffer.concat([bytes, payload]);
}
function m4a(handler = "soun"): Buffer {
  const hdlr = Buffer.concat([Buffer.alloc(8), Buffer.from(handler)]);
  return Buffer.concat([
    box("ftyp", Buffer.from("M4A     ")),
    box("mdat", Buffer.from([0])),
    box("moov", box("trak", box("mdia", box("hdlr", hdlr)))),
  ]);
}
function ogg(): Buffer {
  const header = Buffer.alloc(28);
  header.write("OggS", 0);
  header[26] = 1;
  header[27] = 8;
  return Buffer.concat([header, Buffer.from("OpusHead")]);
}
function flac(): Buffer {
  const header = Buffer.alloc(43);
  header.write("fLaC", 0);
  header[4] = 0x80;
  header.writeUIntBE(34, 5, 3);
  return header;
}
const webm = () => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("webm synthetic A_OPUS")]);

test("bounded audio input validation", async (t) => {
  await t.test("allowlisted MIME and container signatures select canonical extension independent of filename", async () => {
    const cases: [Buffer, string, string, string][] = [
      [syntheticWav(), "audio/x-wav", ".wav", "audio/wav"],
      [Buffer.from([0xff, 0xfb, 0x90, 0x64, 0, 0]), "audio/mpeg", ".mp3", "audio/mpeg"],
      [ogg(), "audio/ogg", ".ogg", "audio/ogg"],
      [flac(), "audio/flac", ".flac", "audio/flac"],
      [webm(), "audio/webm;codecs=opus", ".webm", "audio/webm"],
      [m4a(), "audio/mp4", ".m4a", "audio/mp4"],
    ];
    for (const [bytes, mime, extension, canonical] of cases) {
      const got = await validateAudioFile(fixture(bytes, mime));
      assert.equal(got.extension, extension);
      assert.equal(got.contentType, canonical);
      assert.deepEqual(got.bytes, bytes);
    }
  });
  await t.test("empty, unsupported, mismatched, video and oversized audio are rejected", async () => {
    const rejection = (status: number) => (error: unknown) =>
      error instanceof UploadValidationError && error.status === status;
    await assert.rejects(validateAudioFile(fixture(Buffer.alloc(0), "audio/wav")), rejection(400));
    await assert.rejects(validateAudioFile(fixture(syntheticWav(), "text/html")), rejection(415));
    await assert.rejects(validateAudioFile(fixture(syntheticWav(), "audio/mpeg")), rejection(415));
    await assert.rejects(validateAudioFile(fixture(m4a("vide"), "audio/mp4")), rejection(415));
    await assert.rejects(validateAudioFile(fixture(Buffer.concat([webm(), Buffer.from("V_VP9")]), "audio/webm")), rejection(415));
    await assert.rejects(validateAudioFile(fixture(Buffer.alloc(MAX_AUDIO_UPLOAD_BYTES + 1), "audio/wav")), rejection(413));
  });
  await t.test("chunked oversized request with no length is stopped at stream cap", async () => {
    let cancelled = false;
    let count = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        count++;
        controller.enqueue(new Uint8Array(Math.ceil(MAX_RECORDING_REQUEST_BYTES / 2) + 1));
      },
      cancel() { cancelled = true; },
    });
    const request = new Request("http://localhost/api/recordings", {
      method: "POST", headers: { "content-type": "multipart/form-data; boundary=fake" },
      body: stream, duplex: "half",
    } as RequestInit & { duplex: "half" });
    assert.equal(request.headers.get("content-length"), null);
    await assert.rejects(readRecordingUpload(request), (error: unknown) => error instanceof UploadValidationError && error.status === 413);
    assert.equal(cancelled, true);
    assert.ok(count <= 3);
  });
  await t.test("bounded text-only upload validates metadata and rejects unsafe/duplicate fields", async () => {
    const form = new FormData();
    form.set("title", "Fictional handover");
    form.set("transcript", "Fictional staff scheduling note");
    const make = () => new Request("http://localhost/api/recordings", { method: "POST", body: form });
    const result = await readRecordingUpload(make());
    assert.equal(result.title, "Fictional handover");
    assert.equal(result.transcript, "Fictional staff scheduling note");
    form.set("title", "x".repeat(241));
    await assert.rejects(readRecordingUpload(make()), UploadValidationError);
    form.set("title", "Fictional handover");
    form.set("userId", "untrusted");
    await assert.rejects(readRecordingUpload(make()), UploadValidationError);
  });
  await t.test("exclusive local creation refuses overwrite and rollback refuses a replaced inode", async () => {
    const cwd = process.cwd();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vox-upload-"));
    process.chdir(tmp);
    process.env.PROD = "false";
    process.env.NEXT_PUBLIC_DEMO_MODE = "true";
    try {
      const id = "11111111-1111-4111-8111-111111111111";
      const file = fixture(syntheticWav(), "audio/wav");
      const first = await saveAudioFile(id, file);
      assert.ok(first.rollbackNewLocalBlob);
      const target = path.join("data", "demo", "uploads", "demo-user", id, id + ".wav");
      assert.equal(fs.existsSync(target), true);
      await assert.rejects(saveAudioFile(id, file));
      assert.deepEqual(fs.readFileSync(target), syntheticWav());
      fs.renameSync(target, target + ".prior");
      fs.writeFileSync(target, "replacement-fixture", { flag: "wx" });
      assert.equal(await first.rollbackNewLocalBlob(), false);
      assert.equal(fs.readFileSync(target, "utf8"), "replacement-fixture");
    } finally {
      process.chdir(cwd);
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
