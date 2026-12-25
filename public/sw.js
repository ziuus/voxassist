/* VoxAssist privacy migration worker. No fetch handler and no offline cache.
 * This replaces the historical next-pwa/Workbox worker at the same URL.
 * Keep this file available for previously installed clients to update.
 */
const LEGACY_VOX_CACHES = [
  "start-url", "google-fonts-webfonts", "google-fonts-stylesheets",
  "static-font-assets", "static-image-assets", "next-image",
  "static-audio-assets", "static-video-assets", "static-js-assets",
  "static-style-assets", "next-data", "static-data-assets", "apis",
  "others", "cross-origin",
];

function legacyVoxCache(name) {
  const scope = self.registration.scope;
  return LEGACY_VOX_CACHES.includes(name) ||
    name === "workbox-precache-v2-" + scope ||
    name === "workbox-runtime-" + scope;
}

async function retireWorker() {
  try {
    // Stop the old caching worker controlling clients before removing its caches.
    await self.clients.claim();
    const names = await caches.keys();
    const deletions = await Promise.allSettled(names.filter(legacyVoxCache).map((name) => caches.delete(name)));
    if (deletions.every((result) => result.status === "fulfilled")) {
      await self.registration.unregister();
    }
  } catch {
    // If purge fails, keep this inert worker installed and allow a retry.
    // There is intentionally no fetch event listener or offline fallback.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(retireWorker());
});

self.addEventListener("message", (event) => {
  if (event.data === "VOXASSIST_PRIVACY_RESET") event.waitUntil(retireWorker());
});
