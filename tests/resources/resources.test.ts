import { describe, expect, it } from "vitest";
import { fromInputFiles } from "../../src/resources/pick";
import { mimeOf, PreparedFolderSource, validateFolder } from "../../src/resources/source";

const file = (name: string, content: string, rel: string) => {
  const f = new File([content], name);
  Object.defineProperty(f, "webkitRelativePath", { value: rel });
  return f;
};
const folder = (manifest: unknown, extra: Record<string, string> = {}) =>
  new PreparedFolderSource(
    new Map<string, Blob>([
      [
        "manifest.json",
        new Blob([
          typeof manifest === "string" ? manifest : JSON.stringify(manifest),
        ]),
      ],
      ...Object.entries(extra).map(
        ([k, v]) => [k, new Blob([v])] as [string, Blob],
      ),
    ]),
  );

describe("resource folder", () => {
  it("drops the picked folder's own name from <input webkitdirectory> paths", () => {
    const s = fromInputFiles([
      file("a.png", "x", "res/plates/a.png"),
      file("manifest.json", "{}", "res/manifest.json"),
    ]);
    expect(s.list().sort()).toEqual(["manifest.json", "plates/a.png"]);
    expect(s.has("plates/a.png")).toBe(true);
  });
  it("accepts a folder whose files match the manifest", async () => {
    expect(
      await validateFolder(
        folder(
          { version: 1, files: { "plates/a.png": 3 } },
          { "plates/a.png": "abc" },
        ),
      ),
    ).toEqual({ ok: true });
  });
  it("reports missing and wrong-size files", async () => {
    const v = await validateFolder(
      folder(
        { version: 1, files: { "a.png": 3, "b.png": 1, "c.png": 1 } },
        { "a.png": "abc", "b.png": "toolong" },
      ),
    );
    expect(v).toEqual({
      ok: false,
      reason: "files",
      missing: ["c.png"],
      wrongSize: ["b.png"],
    });
  });
  it("rejects a folder without a readable manifest", async () => {
    expect(
      await validateFolder(new PreparedFolderSource(new Map())),
    ).toMatchObject({ reason: "no-manifest" });
    expect(await validateFolder(folder("not json"))).toMatchObject({
      reason: "bad-manifest",
    });
    expect(await validateFolder(folder({ version: 1 }))).toMatchObject({
      reason: "bad-manifest",
    });
  });
  it("types the api data without an extension and the json files", () => {
    expect(mimeOf("api/scenarios")).toBe("application/json");
    expect(mimeOf("json/lang/uk.json")).toBe("application/json");
    expect(mimeOf("TECH.ALL")).toBe("application/octet-stream");
    expect(mimeOf("audio/music/a.ogg")).toBe("audio/ogg");
    expect(mimeOf("plates/a.PNG")).toBe("image/png");
  });
});
