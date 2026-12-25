import fs from "fs";
import path from "path";
import { Recording } from "./types";

import { requireDemoStorage, StorageUnavailableError } from "./storageSafety";

function recordingsFile() {
  requireDemoStorage();
  return path.join(process.cwd(), "data", "demo", "recordings.json");
}

function readRecordings(): Recording[] {
  const file = recordingsFile();
  try {
    const data: unknown = JSON.parse(fs.readFileSync(file, "utf-8"));
    if (!Array.isArray(data)) throw new Error("Invalid demo storage");
    return data;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new StorageUnavailableError();
    // An existing empty array is valid and never triggers reseeding.
    const fixtures = syntheticDemoData();
    writeRecordings(fixtures);
    return fixtures;
  }
}

function writeRecordings(recordings: Recording[]) {
  const file = recordingsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(recordings, null, 2), { encoding: "utf8", mode: 0o600 });
}

function generateId(): string {
  return `local_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getAllRecordings(): Recording[] {
  return readRecordings();
}

export function getRecordingById(id: string): Recording | null {
  const recordings = readRecordings();
  return recordings.find(r => r.id === id) || null;
}

export async function searchRecordings(params: {
  patientName?: string;
  doctorName?: string;
  query?: string;
  limit?: number;
}): Promise<Recording[]> {
  let recordings = readRecordings();

  if (params.patientName) {
    const q = params.patientName.toLowerCase();
    recordings = recordings.filter(r => r.patientName?.toLowerCase().includes(q));
  }
  if (params.doctorName) {
    const q = params.doctorName.toLowerCase();
    recordings = recordings.filter(r => r.doctorName?.toLowerCase().includes(q));
  }
  if (params.query) {
    const q = params.query.toLowerCase();
    recordings = recordings.filter(
      r =>
        r.title?.toLowerCase().includes(q) ||
        r.transcript?.toLowerCase().includes(q) ||
        (r.report && JSON.stringify(r.report).toLowerCase().includes(q))
    );
  }

  const limit = params.limit || 10;
  return recordings.slice(0, limit);
}

export async function createRecording(data: {
  title: string;
  patientName?: string;
  doctorName?: string;
}): Promise<Recording> {
  const recordings = readRecordings();
  const now = new Date().toISOString();
  const recording: Recording = {
    id: generateId(),
    userId: "demo-user",
    title: data.title,
    patientName: data.patientName || undefined,
    doctorName: data.doctorName || undefined,
    date: now,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
  recordings.push(recording);
  writeRecordings(recordings);
  return recording;
}

export async function createRecordingWithId(data: {
  externalId: string;
  title: string;
  patientName?: string;
  doctorName?: string;
  userId?: string;
}): Promise<Recording> {
  const recordings = readRecordings();
  const now = new Date().toISOString();
  const recording: Recording = {
    id: data.externalId,
    userId: data.userId || "demo-user",
    title: data.title,
    patientName: data.patientName || undefined,
    doctorName: data.doctorName || undefined,
    date: now,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };
  recordings.push(recording);
  writeRecordings(recordings);
  return recording;
}

export async function updateRecording(
  id: string,
  updates: Partial<Recording>
): Promise<Recording | null> {
  const recordings = readRecordings();
  const index = recordings.findIndex(r => r.id === id);
  if (index === -1) {
    // Create a new recording with this data
    const now = new Date().toISOString();
    const recording: Recording = {
      id,
      userId: "demo-user",
      title: updates.title || "Untitled Recording",
      patientName: updates.patientName || undefined,
      doctorName: updates.doctorName || undefined,
      date: updates.date || now,
      status: updates.status || "pending",
      transcript: updates.transcript || undefined,
      report: updates.report || undefined,
      errorMessage: updates.errorMessage || undefined,
      duration: updates.duration || undefined,
      audioFileName: updates.audioFileName || undefined,
      audioStorageKey: updates.audioStorageKey || undefined,
      audioMimeType: updates.audioMimeType || undefined,
      createdAt: now,
      updatedAt: now,
    };
    recordings.push(recording);
    writeRecordings(recordings);
    return recording;
  }

  recordings[index] = {
    ...recordings[index],
    ...updates,
    id: recordings[index].id,
    updatedAt: new Date().toISOString(),
  };
  writeRecordings(recordings);
  return recordings[index];
}

export async function deleteRecording(id: string): Promise<boolean> {
  const recordings = readRecordings();
  const index = recordings.findIndex(r => r.id === id);
  if (index === -1) return false;
  recordings.splice(index, 1);
  writeRecordings(recordings);
  return true;
}

/** Fictional administrative example, not a clinical record or medical recommendation. */
function syntheticDemoData(): Recording[] {
  const now = new Date().toISOString();
  return [{
    id: "demo-fictional-admin-01",
    userId: "demo-user",
    title: "[SYNTHETIC DEMO] Staff scheduling handover",
    date: now.slice(0, 10),
    status: "transcribed",
    transcript: "Fictional example: reserve the training room on Monday and send the team a reminder.",
    createdAt: now,
    updatedAt: now,
  }];
}
