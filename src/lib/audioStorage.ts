import fs from "fs/promises";
import path from "path";
import os from "os";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getRuntimeConfig } from "./env";

import { StorageUnavailableError } from "./storageSafety";
import { requireRecordingActor } from "./recordingAccess";
import { canonicalAudioMime, validateAudioFile } from "./audioUpload";

function localUploadsDir() {
  const config = getRuntimeConfig();
  return config.demoMode
    ? path.join(process.cwd(), "data", "demo", "uploads")
    : path.join(process.cwd(), "data", "uploads");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function recordingOwner(): string {
  return getRuntimeConfig().demoMode ? "demo-user" : requireRecordingActor().id;
}

function isValidFilename(id: string, filename: string): boolean {
  return UUID.test(id) && filename.startsWith(id + ".") &&
    /^\.[a-z0-9]{1,10}$/.test(filename.slice(id.length)) && Boolean(canonicalAudioMime(filename));
}

/**
 * Audio objects are bound to a verified actor as well as the record ID.
 * A row under another owner (even if it reuses a deleted/orphaned record ID)
 * cannot reference the former owner's object.
 */
export function isRecordingAudioKey(id: string, key: string): boolean {
  const parts = key.split("/");
  const demo = getRuntimeConfig().demoMode;
  if (demo && parts.length === 3) {
    return parts[0] === "recordings" && parts[1] === id && isValidFilename(id, parts[2]);
  }
  return parts.length === 4 && parts[0] === "recordings" &&
    parts[1] === recordingOwner() && parts[2] === id && isValidFilename(id, parts[3]);
}

function assertAudioKey(key: string, recordingId?: string): string[] {
  const parts = key.split("/");
  const id = recordingId || (parts.length === 4 ? parts[2] : parts[1]);
  if (!id || !isRecordingAudioKey(id, key)) throw new StorageUnavailableError();
  return parts;
}

export function getLocalAudioPath(key: string) {
  const parts = assertAudioKey(key);
  if (getRuntimeConfig().demoMode && parts.length === 3) {
    // Existing synthetic demo audio only; never imports legacy normal-mode files.
    return path.join(localUploadsDir(), parts[2]);
  }
  return path.join(localUploadsDir(), parts[1], parts[2], parts[3]);
}

const PRESIGNED_URL_TTL_SECONDS = 60 * 30;

type StorageMode = "local" | "s3";

interface StoredAudio {
  audioFileName: string;
  audioStorageKey: string;
  audioMimeType: string;
  rollbackNewLocalBlob?: () => Promise<boolean>;
}

interface TranscriptionFile {
  filePath: string;
  cleanup: () => Promise<void>;
}

let _s3Client: S3Client | null = null;
function getStorageMode(): StorageMode {
  const config = getRuntimeConfig();
  if (config.demoMode) return "local";
  if (config.audioStorageMode === "s3" && (!config.awsS3Bucket || !config.awsS3Region)) {
    throw new StorageUnavailableError();
  }
  return config.audioStorageMode;
}

function getS3Config() {
  const bucket = process.env.AWS_S3_BUCKET;
  const region = process.env.AWS_S3_REGION;
  if (!bucket || !region) {
    throw new Error("S3 storage is enabled but AWS_S3_BUCKET or AWS_S3_REGION is missing");
  }

  return {
    bucket,
    region,
    endpoint: process.env.AWS_S3_ENDPOINT,
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  };
}

function getS3Client(): S3Client {
  if (_s3Client) {
    return _s3Client;
  }

  const config = getS3Config();
  _s3Client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: process.env.AWS_S3_FORCE_PATH_STYLE === "true",
    credentials:
      config.accessKeyId && config.secretAccessKey
        ? {
            accessKeyId: config.accessKeyId,
            secretAccessKey: config.secretAccessKey,
          }
        : undefined,
  });

  return _s3Client;
}

function getAudioStorageKey(recordingId: string, fileName: string): string {
  return `recordings/${recordingOwner()}/${recordingId}/${fileName}`;
}

async function discardIfSameLocalBlob(file: string, dev: number, ino: number): Promise<boolean> {
  try {
    const current = await fs.lstat(file);
    if (!current.isFile() || current.dev !== dev || current.ino !== ino) return false;
    // Best-effort identity check, not an atomic object/database transaction.
    await fs.unlink(file);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

export async function saveAudioFile(
  recordingId: string,
  audioFile: File
): Promise<StoredAudio> {
  const validated = await validateAudioFile(audioFile);
  const ext = validated.extension;
  const audioFileName = `${recordingId}${ext}`;
  const audioStorageKey = getAudioStorageKey(recordingId, audioFileName);
  assertAudioKey(audioStorageKey, recordingId);
  const audioBuffer = validated.bytes;
  const mode = getStorageMode();

  if (mode === "local") {
    const target = getLocalAudioPath(audioStorageKey);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    // Only a successful exclusive creation earns a cleanup capability.
    const handle = await fs.open(target, "wx", 0o600);
    let identity: { dev: number; ino: number } | undefined;
    try {
      const stat = await handle.stat();
      identity = { dev: stat.dev, ino: stat.ino };
      await handle.writeFile(audioBuffer);
    } catch (error) {
      if (identity) await discardIfSameLocalBlob(target, identity.dev, identity.ino);
      throw error;
    } finally {
      await handle.close();
    }
    if (!identity) throw new StorageUnavailableError();
    const { dev, ino } = identity;
    return {
      audioFileName,
      audioStorageKey,
      audioMimeType: validated.contentType,
      rollbackNewLocalBlob: () => discardIfSameLocalBlob(target, dev, ino),
    };
  }

  const s3 = getS3Client();
  const { bucket } = getS3Config();

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: audioStorageKey,
      Body: audioBuffer,
      ContentType: validated.contentType,
      CacheControl: "no-store",
      IfNoneMatch: "*",
    })
  );

  return {
    audioFileName,
    audioStorageKey,
    audioMimeType: validated.contentType,
  };
}

export async function deleteAudioFile(audioStorageKey?: string): Promise<void> {
  if (!audioStorageKey) return;
  assertAudioKey(audioStorageKey);

  const mode = getStorageMode();
  if (mode === "local") {
    const localPath = getLocalAudioPath(audioStorageKey);
    try {
      await fs.unlink(localPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    return;
  }

  const s3 = getS3Client();
  const { bucket } = getS3Config();
  await s3.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: audioStorageKey,
    })
  );
}

export async function getAudioPlaybackUrl(
  recordingId: string,
  audioStorageKey: string
): Promise<string> {
  assertAudioKey(audioStorageKey, recordingId);
  const mode = getStorageMode();

  if (mode === "local") {
    return `/api/recordings/${recordingId}/audio`;
  }

  const s3 = getS3Client();
  const { bucket } = getS3Config();

  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: bucket,
      Key: audioStorageKey,
      ResponseContentType: canonicalAudioMime(audioStorageKey),
      ResponseCacheControl: "no-store",
      ResponseContentDisposition: "inline",
    }),
    { expiresIn: PRESIGNED_URL_TTL_SECONDS }
  );
}

export async function getAudioPathForTranscription(
  audioStorageKey: string
): Promise<TranscriptionFile> {
  assertAudioKey(audioStorageKey);
  const mode = getStorageMode();

  if (mode === "local") {
    return {
      filePath: getLocalAudioPath(audioStorageKey),
      cleanup: async () => {
        // Local mode does not create temporary files.
      },
    };
  }

  const s3 = getS3Client();
  const { bucket } = getS3Config();
  const object = await s3.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: audioStorageKey,
    })
  );

  const bytes = await object.Body?.transformToByteArray();
  if (!bytes) {
    throw new Error("Unable to download audio file from S3");
  }

  const tempPath = path.join(
    os.tmpdir(),
    `voxassist-${Date.now()}-${path.basename(audioStorageKey)}`
  );
  await fs.writeFile(tempPath, Buffer.from(bytes));

  return {
    filePath: tempPath,
    cleanup: async () => {
      try {
        await fs.unlink(tempPath);
      } catch {
        // Ignore cleanup errors for temp files.
      }
    },
  };
}

export function getAudioStorageModeForDebug(): StorageMode {
  return getStorageMode();
}
