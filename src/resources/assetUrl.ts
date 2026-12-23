// URL of a public/ asset or /api resource under the deployment base (vite `base`; "/" in dev, "/<repo>/" on GitHub Pages).
// Takes the path with or without the leading slash. BASE_URL is read at call time.
export const assetUrl = (path: string): string =>
  (import.meta.env?.BASE_URL ?? "/") + path.replace(/^\//, "");
