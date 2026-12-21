import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  // Next.js preserves JSX for its own compiler; component tests must transform it.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "apps/tutor-pwa/src"),
      "@tutor-advantage/database": path.resolve(
        __dirname,
        "packages/database/src/index.ts",
      ),
      "@tutor-advantage/shared-config/dist": path.resolve(__dirname, "packages/shared-config/src"),
      "@tutor-advantage/shared-config": path.resolve(
        __dirname,
        "packages/shared-config/src/index.ts",
      ),
      "@tutor-advantage/design-tokens": path.resolve(
        __dirname,
        "packages/design-tokens/src/index.ts",
      ),
      "@tutor-advantage/ui/volume": path.resolve(
        __dirname,
        "packages/ui/src/lib/volume.tsx",
      ),
      "@tutor-advantage/ui": path.resolve(
        __dirname,
        "packages/ui/src/index.ts",
      ),
      "@tutor-advantage/api-client": path.resolve(
        __dirname,
        "packages/api-client/src/index.ts",
      ),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "tutor",
          exclude: ["**/dist/**", "**/.next/**", "**/node_modules/**", "apps/storytime/**"],
        },
      },
      "./apps/storytime/vitest.config.ts",
    ],
    globals: true,
    environment: "node",
    include: [
      "apps/**/*.{test,spec}.{ts,tsx}",
      "packages/**/*.{test,spec}.{ts,tsx}",
      "services/**/*.{test,spec}.{ts,tsx}",
    ],
    exclude: [
      "**/dist/**",
      "**/.next/**",
      "**/node_modules/**",
    ],
    restoreMocks: true,
    clearMocks: true,
    coverage: {
      exclude: [
        "**/dist/**",
        "**/.next/**",
        "**/node_modules/**",
        "**/*.{test,spec}.{ts,tsx}",
      ],
      thresholds: {
        statements: 44,
        branches: 40,
        functions: 49,
        lines: 45,
        "services/finance-mlm-service/src/services/settlementService.ts": {
          statements: 70,
          branches: 60,
        },
      },
    },
  },
});
