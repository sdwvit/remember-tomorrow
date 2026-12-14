import { PreparedFolderSource } from "./source";

type DirHandle = {
  kind: "directory";
  name: string;
  entries(): AsyncIterable<[string, DirHandle | FileHandle]>;
};
type FileHandle = { kind: "file"; getFile(): Promise<File> };

const walk = async (dir: DirHandle, prefix: string, out: Map<string, Blob>) => {
  for await (const [name, h] of dir.entries()) {
    if (h.kind === "directory") await walk(h, prefix + name + "/", out);
    else out.set(prefix + name, await h.getFile());
  }
};

/** Pick a folder with the File System Access API, or null when the user cancels. */
export const pickWithDirectoryPicker =
  async (): Promise<PreparedFolderSource | null> => {
    let dir: DirHandle;
    try {
      dir = await (
        window as unknown as { showDirectoryPicker(): Promise<DirHandle> }
      ).showDirectoryPicker();
    } catch {
      return null; // cancelled
    }
    const files = new Map<string, Blob>();
    await walk(dir, "", files);
    return new PreparedFolderSource(files);
  };

/** Files from <input webkitdirectory>: webkitRelativePath starts with the picked folder's name, which is dropped. */
export const fromInputFiles = (list: ArrayLike<File>): PreparedFolderSource => {
  const files = new Map<string, Blob>();
  for (const f of Array.from(list)) {
    const rel =
      (f as File & { webkitRelativePath?: string }).webkitRelativePath ||
      f.name;
    files.set(rel.split("/").slice(1).join("/") || rel, f);
  }
  return new PreparedFolderSource(files);
};

export const canUseDirectoryPicker = () =>
  typeof window !== "undefined" && "showDirectoryPicker" in window;

/** Pick with the best means available: the directory picker where it exists, else a hidden <input webkitdirectory>. */
export const pickFolder = (): Promise<PreparedFolderSource | null> => {
  if (canUseDirectoryPicker()) return pickWithDirectoryPicker();
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.setAttribute("webkitdirectory", "");
    input.onchange = () =>
      resolve(input.files?.length ? fromInputFiles(input.files) : null);
    input.oncancel = () => resolve(null);
    input.click();
  });
};
