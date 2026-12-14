import { assetUrl } from "../lib/assetUrl";
// Startup probe: are the resources reachable? The manifest of a prepared folder, or a key asset served by the dev server (public/).
const KEY_ASSET = assetUrl("/ui/common/plates/normal.png");

const ok = async (url: string, type: RegExp) => {
  try {
    const r = await fetch(url, { cache: "no-store" });
    return r.ok && type.test(r.headers.get("content-type") ?? "");
  } catch {
    return false;
  }
};

// The game data (TECH.json and friends) is served as TECH.json (a static file in public/) and /api/*: the dev server reads the lang/scenario data from the game folder, the service worker from the cache.
// (The dev server answers an unknown path with index.html, so an HTML reply counts as missing.)
const gameDataPresent = async () => {
  try {
    const r = await fetch(assetUrl("/json/TECH.json"), { cache: "no-store" });
    return r.ok && !/html/.test(r.headers.get("content-type") ?? "");
  } catch {
    return false;
  }
};

export const resourcesPresent = async () =>
  ((await ok(assetUrl("/manifest.json"), /json/)) ||
    (await ok(KEY_ASSET, /^image\//))) &&
  (await gameDataPresent());
