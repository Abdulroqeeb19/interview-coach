import { defineConfig } from "vitest/config";

// The desktop tests only. mobile/ has its own Vitest config and its own dependencies.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    environment: "node",
  },
});
