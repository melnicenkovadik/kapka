import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": path.join(dirname, "src") } },
  // WHY not the usual 5 s: the longest tests take 1.5 s of pure work, and on a Mac that also builds the app they ran out of time.
  test: { environment: "node", include: ["src/**/*.test.ts"], testTimeout: 30_000 },
});
