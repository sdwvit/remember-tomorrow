import { assetUrl } from "../lib/assetUrl";
import { mimeOf, type ResourceSource } from "./source";

// The installed resources live in Cache Storage; the service worker (public/sw.js) answers requests from it.
export const CACHE_NAME = "rt-resources";
// Cache keys are base-relative ("/plates/x.png"); the service worker strips the deployment base from the request path before the lookup.
export const urlOf = (path: string) => "/" + path;

/** Copy everything a source lists into the cache (replacing what was there, unless merge is set). */
export const installResources = async (
  source: ResourceSource,
  onProgress?: (done: number, total: number) => void,
  merge = false,
) => {
  if (!merge) await caches.delete(CACHE_NAME);
  const cache = await caches.open(CACHE_NAME);
  const paths = source.list();
  let done = 0;
  for (const path of paths) {
    const blob = (await source.get(path))!;
    await cache.put(
      urlOf(path),
      new Response(blob, {
        headers: {
          "content-type": mimeOf(path),
          "content-length": String(blob.size),
        },
      }),
    );
    onProgress?.(++done, paths.length);
  }
};

export const hasInstalledResources = async () =>
  typeof caches !== "undefined" && (await caches.has(CACHE_NAME));

/** Register the service worker and wait until it controls the page. */
export const registerWorker = async () => {
  if (!("serviceWorker" in navigator)) throw new Error("no service worker");
  const reg = await navigator.serviceWorker.register(assetUrl("sw.js"), {
    scope: assetUrl(""),
  });
  await navigator.serviceWorker.ready;
  return reg;
};
