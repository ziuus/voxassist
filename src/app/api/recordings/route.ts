import { withRecordingAccess } from "@/lib/recordingAccess";
import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { getAllRecordings, assertRecordingStorageAvailable, saveRecording } from "@/lib/storage";
import { Recording } from "@/lib/types";
import { readRecordingUpload } from "@/lib/recordingUploadRequest";
import { UploadValidationError } from "@/lib/audioUpload";
import { RecordingInsertRejectedError } from "@/lib/storageSafety";
import { getAudioPlaybackUrl, saveAudioFile, isRecordingAudioKey } from "@/lib/audioStorage";

export const runtime = "nodejs";

async function handleGET(_request: NextRequest) {
  const recordings = await getAllRecordings();

  const withPlayback = await Promise.all(
    recordings.map(async (recording) => {
      const audioStorageKey = recording.audioStorageKey ?? recording.audioFileName;
      if (!audioStorageKey || !isRecordingAudioKey(recording.id, audioStorageKey)) {
        return recording;
      }

      return {
        ...recording,
        audioStorageKey,
        audioPlaybackUrl: await getAudioPlaybackUrl(recording.id, audioStorageKey),
      } satisfies Recording;
    })
  );

  return NextResponse.json(withPlayback);
}

async function handlePOST(request: NextRequest) {
  assertRecordingStorageAvailable();
  let input;
  try {
    input = await readRecordingUpload(request);
  } catch (error) {
    if (error instanceof UploadValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
  const { title, patientName, doctorName, medicalSpecialty, transcript, audio: audioFile } = input;

  const id = uuidv4();
  const now = new Date().toISOString();

  let stored: Awaited<ReturnType<typeof saveAudioFile>> | undefined;
  if (audioFile) {
    try {
      stored = await saveAudioFile(id, audioFile);
    } catch (error) {
      if (error instanceof UploadValidationError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      throw error;
    }
  }
  const audioFileName = stored?.audioFileName;
  const audioStorageKey = stored?.audioStorageKey;
  const audioMimeType = stored?.audioMimeType;

  const recording: Recording = {
    id,
    title,
    patientName,
    doctorName,
    medicalSpecialty,
    date: new Date().toISOString().split("T")[0],
    status: transcript ? "transcribed" : "pending",
    audioFileName,
    audioStorageKey,
    audioMimeType,
    transcript: transcript || undefined,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await saveRecording(recording, true);
  } catch (error) {
    if (error instanceof RecordingInsertRejectedError && stored?.rollbackNewLocalBlob) {
      if (!await stored.rollbackNewLocalBlob()) {
        console.warn("VoxAssist: newly created local audio requires cleanup review.");
      }
    }
    // An uncertain insert outcome must not delete a potentially committed record's file.
    throw error;
  }

  const response: Recording = {
    ...recording,
    audioPlaybackUrl: audioStorageKey
      ? await getAudioPlaybackUrl(recording.id, audioStorageKey)
      : undefined,
  };

  return NextResponse.json(response, { status: 201 });
}

export const GET = withRecordingAccess(handleGET);
export const POST = withRecordingAccess(handlePOST);
