import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { legacyVoxCacheNames, resetLegacyVoxCache } from "../lib/privacyCache";
import nextConfig from "../../next.config";

const origin = "https://voxassist.example.invalid";
const scope = origin + "/";
const historical = [
  "start-url", "google-fonts-webfonts", "google-fonts-stylesheets",
  "static-font-assets", "static-image-assets", "next-image",
  "static-audio-assets", "static-video-assets", "static-js-assets",
  "static-style-assets", "next-data", "static-data-assets", "apis",
  "others", "cross-origin",
  "workbox-precache-v2-" + scope, "workbox-runtime-" + scope,
];
const other = ["unrelated-cache", "workbox-precache-v2-" + origin + "/other/"];
const migrationMessage = "VOXASSIST_PRIVACY_RESET";

function workerFixture() {
  const contents = new Set([...historical, ...other]);
  const listeners = new Map<string, (event: any) => void>();
  const operations: string[] = [];
  let failDeletion = false;
  const self = {
    registration: {
      scope,
      unregister: async () => { operations.push("unregister"); return true; },
    },
    clients: { claim: async () => { operations.push("claim"); } },
    skipWaiting: async () => { operations.push("skipWaiting"); },
    addEventListener: (event: string, callback: (event: any) => void) => {
      listeners.set(event, callback);
    },
  };
  // Deliberately do not define fetch, caches.open, put, match or importScripts:
  // a caching or external import attempt would fail this synthetic test.
  vm.runInNewContext(fs.readFileSync("public/sw.js", "utf8"), {
    self,
    caches: {
      keys: async () => [...contents],
      delete: async (name: string) => {
        operations.push("delete:" + name);
        if (failDeletion && name === "apis") throw new Error("synthetic purge outage");
        return contents.delete(name);
      },
    },
  });
  const fire = async (type: string, data?: unknown) => {
    let promise: Promise<unknown> | undefined;
    const listener = listeners.get(type);
    assert.ok(listener, "missing worker event " + type);
    listener({ data, waitUntil: (work: Promise<unknown>) => { promise = work; } });
    await promise;
  };
  return { contents, listeners, operations, fire, fail: (value: boolean) => { failDeletion = value; } };
}

test("service worker retires rather than caches private responses", async (t) => {
  await t.test("actual migration script has no fetch handler, precache, cache open or import", async () => {
    const worker = workerFixture();
    assert.deepEqual([...worker.listeners.keys()], ["install", "activate", "message"]);
    assert.equal(worker.listeners.has("fetch"), false);
    // There is no code capable of serving an offline API, account, audio or signed-URL response.
    assert.equal(worker.operations.length, 0);
    await worker.fire("install");
    assert.deepEqual(worker.operations, ["skipWaiting"]);
    await worker.fire("activate");
    assert.equal(worker.operations[1], "claim");
    assert.equal(worker.operations.at(-1), "unregister");
    assert.deepEqual([...worker.contents], other);
    assert.deepEqual(worker.operations.filter((x) => x.startsWith("delete:")).map((x) => x.slice(7)).sort(), [...historical].sort());
  });

  await t.test("failed cache deletion leaves network-only worker active; reset retries", async () => {
    const worker = workerFixture();
    worker.fail(true);
    await worker.fire("activate");
    assert.equal(worker.contents.has("apis"), true);
    assert.equal(worker.operations.includes("unregister"), false);
    assert.equal(worker.listeners.has("fetch"), false);
    worker.fail(false);
    await worker.fire("message", "unrelated-message");
    assert.equal(worker.contents.has("apis"), true);
    await worker.fire("message", migrationMessage);
    assert.equal(worker.operations.at(-1), "unregister");
    assert.deepEqual([...worker.contents], other);
  });

  await t.test("client and worker share the exact historical names", () => {
    assert.deepEqual(legacyVoxCacheNames(scope), historical);
    assert.equal(legacyVoxCacheNames(scope).includes(other[1]), false);
  });

  await t.test("client updates only matching worker; clears known caches, never registers new worker", async () => {
    const contents = new Set([...historical, ...other]);
    const notifications: string[] = [];
    const cacheAccess = {
      keys: async () => [...contents],
      delete: async (name: string) => contents.delete(name),
    };
    const reg = {
      scope,
      active: { scriptURL: origin + "/sw.js", postMessage(value: string) { notifications.push(value); } },
      update: async () => { notifications.push("update"); return {} as ServiceWorkerRegistration; },
    };
    await resetLegacyVoxCache(origin, { getRegistration: async (requested) => {
      assert.equal(requested, scope);
      return reg;
    } }, cacheAccess);
    assert.deepEqual(notifications, ["update", migrationMessage]);
    assert.deepEqual([...contents], other);

    contents.add("apis");
    // No registration: known leftover caches are still purged; no new registration occurs.
    await resetLegacyVoxCache(origin, { getRegistration: async () => undefined }, cacheAccess);
    assert.deepEqual([...contents], other);
    contents.add("apis");
    await resetLegacyVoxCache(origin, { getRegistration: async () => ({
      ...reg, active: { ...reg.active, scriptURL: origin + "/unrelated.js" },
    }) }, cacheAccess);
    assert.equal(contents.has("apis"), true, "unrelated worker left untouched");
    assert.deepEqual(notifications, ["update", migrationMessage]);
  });

  await t.test("Next configuration no longer generates Workbox and marks private routes no-store", async () => {
    const source = fs.readFileSync("next.config.ts", "utf8");
    assert.doesNotMatch(source, /import\s+.*from\s+["']next-pwa["']/);
    assert.doesNotMatch(source, /withPWA\s*\(/);
    assert.equal(fs.existsSync("public/workbox-e9849328.js"), false);
    const headers = await nextConfig.headers!();
    const routes = ["/", "/api/:path*", "/dashboard/:path*", "/recordings/:path*", "/settings/:path*", "/chat/:path*", "/login/:path*", "/sw.js"];
    for (const route of routes) {
      assert.ok(headers.some((entry) => entry.source === route && entry.headers.some((h) => h.key === "Cache-Control" && h.value.includes("no-store"))), route);
    }
  });
});
