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
