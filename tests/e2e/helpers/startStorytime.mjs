import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const appDir = process.cwd();
const nextBin = path.resolve(appDir, "../../node_modules/next/dist/bin/next");
const buildIdPath = path.join(appDir, ".next", "BUILD_ID");
const port = process.env.PORT || "3110";

if (!fs.existsSync(buildIdPath)) {
  const build = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: appDir,
    stdio: "inherit",
    env: process.env,
  });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

const server = spawn(process.execPath, [nextBin, "start", "-p", port], {
  cwd: appDir,
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
  },
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.kill(signal);
  });
}

server.on("exit", (code, signal) => {
  if (signal) {
    process.exit(0);
  }
  process.exit(code ?? 0);
});
