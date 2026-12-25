import { withRecordingAccess } from "@/lib/recordingAccess";
import fs from "fs/promises";
import { canonicalAudioMime, MAX_AUDIO_UPLOAD_BYTES } from "@/lib/audioUpload";
import { NextRequest, NextResponse } from "next/server";
import { getRecordingById } from "@/lib/storage";
import { getAudioPlaybackUrl, getAudioStorageModeForDebug, getLocalAudioPath, isRecordingAudioKey } from "@/lib/audioStorage";

export const runtime = "nodejs";

async function handleGET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const recording = await getRecordingById(id);

  if (!recording) {
    return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  }

  const audioStorageKey = recording.audioStorageKey ?? recording.audioFileName;
  if (!audioStorageKey || !isRecordingAudioKey(recording.id, audioStorageKey)) {
    return NextResponse.json({ error: "No audio file available" }, { status: 404 });
  }

  if (getAudioStorageModeForDebug() === "local") {
    const localPath = getLocalAudioPath(audioStorageKey);

    try {
      const stat = await fs.stat(localPath);
      if (!stat.isFile() || stat.size > MAX_AUDIO_UPLOAD_BYTES) {
        return NextResponse.json({ error: "Audio is not available within the supported size limit" }, { status: 413 });
      }
      const audioBuffer = await fs.readFile(localPath);
      const contentType = canonicalAudioMime(audioStorageKey);
      if (!contentType || audioBuffer.length > MAX_AUDIO_UPLOAD_BYTES) {
        return NextResponse.json({ error: "Unsupported audio file" }, { status: 415 });
      }

      return new NextResponse(audioBuffer, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return NextResponse.json({ error: "Audio file not found" }, { status: 404 });
    }
  }

  const signedPlaybackUrl = await getAudioPlaybackUrl(id, audioStorageKey);
  return NextResponse.redirect(signedPlaybackUrl, { status: 307 });
}

export const GET = withRecordingAccess(handleGET);
