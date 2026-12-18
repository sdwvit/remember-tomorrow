import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { groupGlobs, selectGroups, TEST_GROUPS } from "./src/test/groups";

// RT_TESTS picks test groups (one per screen plus engine, host, ...), see src/test/groups.ts. Unset runs everything.
if (process.env.RT_TESTS === "list") {
  console.log(`RT_TESTS groups:\n${Object.entries(TEST_GROUPS).map(([g, d]) => `  ${g.padEnd(12)} ${d.join(", ")}`).join("\n")}`);
  process.exit(0);
}
const groups = selectGroups(process.env.RT_TESTS);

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
          include: groupGlobs(groups, ["*.test.ts", "*.test.tsx"]),
          exclude: ["src/**/*.int.test.tsx", "**/node_modules/**"],
          benchmark: { include: ["src/**/*.bench.ts"] }, // engine speed (npm run bench)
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
          include: groupGlobs(groups, ["*.int.test.tsx"]),
          benchmark: { include: [] },
        },
      },
    ],
  },
});
