// Keep the historical cache names in sync with the migration worker (public/sw.js).
const legacyNames = [
  "start-url", "google-fonts-webfonts", "google-fonts-stylesheets",
  "static-font-assets", "static-image-assets", "next-image",
  "static-audio-assets", "static-video-assets", "static-js-assets",
  "static-style-assets", "next-data", "static-data-assets", "apis",
  "others", "cross-origin",
];

export function legacyVoxCacheNames(scope: string): string[] {
  return [...legacyNames, "workbox-precache-v2-" + scope, "workbox-runtime-" + scope];
}

type Worker = Pick<ServiceWorker, "scriptURL" | "postMessage">;
type Registration = Pick<ServiceWorkerRegistration, "scope" | "update"> & {
  active?: Worker | null;
  waiting?: Worker | null;
  installing?: Worker | null;
};
type CacheAccess = Pick<CacheStorage, "keys" | "delete">;
type WorkerAccess = { getRegistration(scope: string): Promise<Registration | undefined> };

function matchesVoxWorker(worker: Worker | null | undefined, scope: string): boolean {
  if (!worker) return false;
  const script = new URL(worker.scriptURL);
  return script.origin === new URL(scope).origin && script.pathname === "/sw.js";
}

/** Never register a new worker. Only retire the known pre-existing root worker. */
export async function resetLegacyVoxCache(
  origin: string,
  workerAccess?: WorkerAccess,
  cacheAccess?: CacheAccess
): Promise<void> {
  const scope = new URL("/", origin).href;
  let registration: Registration | undefined;
  try {
    registration = await workerAccess?.getRegistration(scope);
  } catch {
    // No verified registration; do not update or delete someone else's caches.
    return;
  }
  if (registration && (
    registration.scope !== scope ||
    ![registration.active, registration.waiting, registration.installing]
      .some((worker) => matchesVoxWorker(worker, scope))
  )) return;

  // The replacement worker also purges after taking control, which closes the
  // window in which an old worker might recreate a cache during this attempt.
  if (registration) {
    try { await registration.update(); } catch { /* Retry when online. */ }
    try {
      if (matchesVoxWorker(registration.active, scope)) {
        registration.active?.postMessage("VOXASSIST_PRIVACY_RESET");
      }
    } catch { /* Legacy worker may already be retired. */ }
  }

  // Clear leftover known buckets even if the old worker was already unregistered.
  try {
    if (cacheAccess) {
      const known = new Set(legacyVoxCacheNames(scope));
      const names = await cacheAccess.keys();
      await Promise.allSettled(names.filter((name) => known.has(name)).map((name) => cacheAccess.delete(name)));
    }
  } catch { /* Retry on the next page load / online event. */ }
}
