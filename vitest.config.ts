import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  // Server layouts are .tsx; compile JSX the way Next does so they can be imported in tests.
  esbuild: { jsx: "automatic" },
  test: {
    globals: true,
    environment: "node",
    testTimeout: 20000,
    hookTimeout: 20000,
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});

