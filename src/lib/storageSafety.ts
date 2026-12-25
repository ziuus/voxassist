import { getRuntimeConfig } from "./env";

export class StorageUnavailableError extends Error {
  constructor() {
    super("Storage is unavailable");
    this.name = "StorageUnavailableError";
  }
}

export function requireDemoStorage(): void {
  if (!getRuntimeConfig().demoMode) throw new StorageUnavailableError();
}

/** Explicit database SQLSTATE rejection; not a transport or ambiguous commit failure. */
export class RecordingInsertRejectedError extends StorageUnavailableError {}
