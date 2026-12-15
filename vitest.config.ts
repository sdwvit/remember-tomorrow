import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Separate from vite.config.ts (which carries the dev-server scenario plugin). Pure logic tests run in node;
// *.int.test.tsx render the real components in happy-dom.
export default defineConfig({
  plugins: [react()],
  test: {
    setupFiles: ["src/test/setup.ts"],
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts", "src/**/*.test.tsx", "tools/**/*.test.ts"],
          exclude: ["src/**/*.int.test.tsx", "node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "int",
          environment: "happy-dom",
          environmentOptions: {
            happyDOM: {
              settings: {
                disableCSSFileLoading: true,
                disableJavaScriptFileLoading: true,
                disableIframePageLoading: true,
                handleDisabledFileLoadingAsSuccess: true,
              },
            },
          },
          include: ["src/**/*.int.test.tsx"],
        },
      },
    ],
  },
});
