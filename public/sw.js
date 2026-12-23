// Serves the game resources the user picked (copied to Cache Storage by src/resources/cache.ts). Anything not cached goes to the network.
const CACHE = "rt-resources";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") {
    return;
  }
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  e.respondWith(answer(req, url));
});
async function answer(req, url) {
  const cache = await caches.open(CACHE);
  // The cache is keyed by base-relative paths; the deployment base is the folder this worker lives in (/ in dev, /<repo>/ on Pages).
  const base = new URL("./", self.location).pathname;
  const path = url.pathname.startsWith(base)
    ? "/" + url.pathname.slice(base.length)
    : url.pathname;
  // The scenario list and files: the server (the dev server scans public/json/scenarios) wins over the copy made at install time, which lacks added
  // scenarios and the Ukrainian titles; where there is no server for them (static hosting answers 404) the cached copy is used.
  if (path.startsWith("/api/scenario")) {
    try {
      const live = await fetch(req);
      if (live.ok) {
        return live;
      }
    } catch {}
  }
  const hit = await cache.match(path);
  if (!hit) {
    return fetch(req);
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!range) {
    return hit;
  }
  // <audio> asks for byte ranges: answer 206 so seeking works.
  const blob = await hit.blob();
  const start =
    range[1] === ""
      ? Math.max(0, blob.size - Number(range[2]))
      : Number(range[1]);
  const end =
    range[1] === "" || range[2] === ""
      ? blob.size - 1
      : Math.min(Number(range[2]), blob.size - 1);
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      "content-type":
        hit.headers.get("content-type") || "application/octet-stream",
      "content-range": `bytes ${start}-${end}/${blob.size}`,
      "content-length": String(end - start + 1),
      "accept-ranges": "bytes",
    },
  });
}
