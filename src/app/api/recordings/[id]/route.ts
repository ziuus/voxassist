import { withRecordingAccess } from "@/lib/recordingAccess";
import { NextRequest, NextResponse } from "next/server";
import {
  getRecordingById,
  deleteRecording,
  saveRecording,
} from "@/lib/storage";
import { deleteAudioFile, getAudioPlaybackUrl, isRecordingAudioKey } from "@/lib/audioStorage";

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
  return NextResponse.json({
    ...recording,
    audioStorageKey,
    audioPlaybackUrl: audioStorageKey && isRecordingAudioKey(recording.id, audioStorageKey)
      ? await getAudioPlaybackUrl(recording.id, audioStorageKey)
      : undefined,
  });
}

async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const recording = await getRecordingById(id);
  if (!recording) {
    return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid recording update" }, { status: 400 });
  }
  const editable = ["title", "transcript", "patientName", "doctorName", "medicalSpecialty"] as const;
  const patch: Partial<typeof recording> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!editable.includes(key as typeof editable[number]) || typeof value !== "string") {
      return NextResponse.json({ error: "Only recording text fields are editable" }, { status: 400 });
    }
    Object.assign(patch, { [key]: value });
  }
  const updated = {
    ...recording,
    ...patch,
    id: recording.id,
    updatedAt: new Date().toISOString(),
  };
  await saveRecording(updated);
  return NextResponse.json(updated);
}

async function handleDELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const existing = await getRecordingById(id);
  if (!existing) {
    return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  }

  const audioKey = existing.audioStorageKey ?? existing.audioFileName;
  if (audioKey && !isRecordingAudioKey(existing.id, audioKey)) {
    return NextResponse.json({ error: "Recording audio ownership cannot be verified" }, { status: 409 });
  }
  await deleteAudioFile(audioKey);

  const deleted = await deleteRecording(id);
  if (!deleted) {
    return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}

export const GET = withRecordingAccess(handleGET);
export const PATCH = withRecordingAccess(handlePATCH);
export const DELETE = withRecordingAccess(handleDELETE);
