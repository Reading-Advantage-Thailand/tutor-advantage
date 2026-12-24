import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";
import { E2E_ADMIN_JWT_SECRET } from "./tests/e2e/helpers/adminAuth";

const isCI = Boolean(process.env.CI);

function resolveExecutablePath(): string | undefined {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  }
  if (!isCI && process.platform === "win32") {
    const candidates = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

const executablePath = resolveExecutablePath();
const nextBinRel = "../../node_modules/next/dist/bin/next";

const sharedServerEnv: Record<string, string> = {
  ENABLE_DEV_ROUTES: "true",
  NEXT_TELEMETRY_DISABLED: "1",
};

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  // Run each app's spec sequentially to avoid simultaneous Webpack cold-compile contention on a single Next dev server,
  // while executing independent app specs concurrently across workers.
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: 2,
  timeout: 90_000,
  expect: {
    timeout: 20_000,
  },
  reporter: isCI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    {
      name: "admin-console",
      testMatch: /admin-console\.spec\.ts/,
      use: {
        baseURL: "http://localhost:3105",
      },
    },
    {
      name: "student-liff",
      testMatch: /student-liff\.spec\.ts/,
      use: {
        baseURL: "http://localhost:3104",
      },
    },
    {
      name: "tutor-pwa",
      testMatch: /tutor-pwa\.spec\.ts/,
      use: {
        baseURL: "http://localhost:3100",
      },
    },
    {
      name: "storytime",
      testMatch: /storytime\.spec\.ts/,
      use: {
        baseURL: "http://localhost:3110",
      },
    },
  ],
  webServer: [
    {
      command: `node ${nextBinRel} dev -p 3105 --turbopack`,
      cwd: path.resolve(__dirname, "apps/admin-console"),
      url: "http://localhost:3105/login",
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...sharedServerEnv,
        JWT_SECRET: E2E_ADMIN_JWT_SECRET,
      },
    },
    {
      // student-liff MUST use Webpack (never --turbopack) so React 19 + Konva / game chunks stay deterministic.
      command: `node ${nextBinRel} dev -p 3104`,
      cwd: path.resolve(__dirname, "apps/student-liff"),
      url: "http://localhost:3104/dev/ui-kit",
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...sharedServerEnv,
        NEXT_PUBLIC_LIFF_ID: "e2e-mock-liff-id",
      },
    },
    {
      command: `node ${nextBinRel} dev -p 3100`,
      cwd: path.resolve(__dirname, "apps/tutor-pwa"),
      url: "http://localhost:3100/dev/ui-kit",
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...sharedServerEnv,
      },
    },
    {
      // storytime has no dev-only routes and must run in production mode (`next start`)
      // so Next.js preserves `next.config.ts` `Cache-Control: private, no-store` on /:locale/tutor/:path*.
      command: "node ../../tests/e2e/helpers/startStorytime.mjs",
      cwd: path.resolve(__dirname, "apps/storytime"),
      url: "http://localhost:3110/api/health",
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        NEXT_TELEMETRY_DISABLED: "1",
        PORT: "3110",
        STORYTIME_TUTOR_ENABLED: "1",
      },
    },
  ],
});
