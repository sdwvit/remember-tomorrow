// The resource layer: every asset URL the game asks for (images, audio, fonts, json, the /api data) is answered from a ResourceSource.
// The first source is a prepared folder (same layout as web/public, plus manifest.json). A source that builds the assets from the original
// game folder can be added later: it only has to implement this interface, and installResources() copies whatever it lists into the cache.
export interface ResourceSource {
  /** Every path the source can serve, relative, forward slashes, no leading slash. */
  list(): string[];
  has(path: string): boolean;
  /** The bytes of one path, or null when absent. */
  get(path: string): Promise<Blob | null>;
}

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  json: "application/json",
  ogg: "audio/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  css: "text/css",
  js: "text/javascript",
  tsv: "text/plain; charset=utf-8",
  txt: "text/plain; charset=utf-8",
};

/** Content type of a resource path. The /api data has no extension: the scenario list is JSON, the language files are text, the rest is bytes. */
export const mimeOf = (path: string): string => {
  if (path === "api/scenarios") {
    return "application/json";
  }
  if (path.startsWith("api/lang/")) {
    return "text/plain; charset=utf-8";
  }
  return MIME[path.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
};

/** A picked folder: a map from relative path to file. */
export class PreparedFolderSource implements ResourceSource {
  constructor(private files: Map<string, Blob>) {}
  list() {
    return [...this.files.keys()];
  }
  has(path: string) {
    return this.files.has(path);
  }
  async get(path: string) {
    return this.files.get(path) ?? null;
  }
}

export type Manifest = { version: 1; files: Record<string, number> };

export type Validation =
  | { ok: true }
  | {
      ok: false;
      reason: "no-manifest" | "bad-manifest" | "files";
      missing: string[];
      wrongSize: string[];
    };

/** Check a picked folder against its manifest.json: every listed file must exist with the listed size. */
export const validateFolder = async (source: ResourceSource): Promise<Validation> => {
  const blob = await source.get("manifest.json");
  if (!blob) {
    return { ok: false, reason: "no-manifest", missing: [], wrongSize: [] };
  }
  let m: Manifest;
  try {
    m = JSON.parse(await blob.text());
    if (!m || typeof m.files !== "object" || m.files === null) {
      throw 0;
    }
  } catch {
    return { ok: false, reason: "bad-manifest", missing: [], wrongSize: [] };
  }
  const missing: string[] = [];
  const wrongSize: string[] = [];
  for (const [path, size] of Object.entries(m.files)) {
    const b = await source.get(path);
    if (!b) {
      missing.push(path);
    } else if (b.size !== size) {
      wrongSize.push(path);
    }
  }
  return missing.length || wrongSize.length ? { ok: false, reason: "files", missing, wrongSize } : { ok: true };
};
