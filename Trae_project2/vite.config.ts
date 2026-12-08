import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    include: [
      "tests/unit/**/*.test.ts",
      "tests/integration/**/*.test.ts",
      "tests/component/**/*.test.tsx",
    ],
    coverage: {
      provider: "v8",
      include: [
        "shared/scoring/**/*.ts",
        "shared/session/**/*.ts",
        "shared/baseline/**/*.ts",
        "shared/text/**/*.ts",
        "server/validation/**/*.ts",
        "server/llm/**/*.ts",
        "server/http/**/*.ts",
        "server/security/**/*.ts",
        "src/db/**/*.ts",
        "src/services/**/*.ts",
      ],
      exclude: ["shared/scoring/index.ts", "src/db/**/*.d.ts"],
      reporter: ["text"],
      thresholds: {
        statements: 95,
        branches: 95,
        functions: 95,
        lines: 95,
      },
    },
  },
});
