import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const SCHEDULER_SCRIPT = path.join(REPO_ROOT, "infra/cloud-scheduler/apply-scheduler.sh");
const SETTLEMENT_CRON_YAML = path.join(REPO_ROOT, "infra/cloud-scheduler/settlement-cron.yaml");
const MONITORING_SCRIPT = path.join(REPO_ROOT, "infra/monitoring/apply-monitoring.sh");

function resolveBashExecutable(): string {
  if (process.platform === "win32") {
    const candidates = [
      "C:\\Program Files\\Git\\bin\\bash.exe",
      "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
      "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return "bash";
}

async function runSchedulerDryRun(extraEnv: Record<string, string> = {}) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "ta-scheduler-dryrun-"));
  const bash = resolveBashExecutable();
  try {
    const { stdout } = await execFileAsync(bash, [SCHEDULER_SCRIPT], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      env: {
        ...process.env,
        DRY_RUN: "1",
        DRY_RUN_OUT: outDir.replace(/\\/g, "/"),
        ...extraEnv,
      },
    });
    const files = fs.readdirSync(outDir).sort();
    const payloads = Object.fromEntries(
      files.map((file) => [
        file.replace(/\.json$/, ""),
        JSON.parse(fs.readFileSync(path.join(outDir, file), "utf8")),
      ]),
    );
    return { stdout, payloads };
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

describe("Cloud Scheduler monthly settlement automation config", () => {
  it("keeps settlement-cron.yaml aligned with ta-monthly-settlement-draft and free of secrets/URLs", () => {
    const yaml = fs.readFileSync(SETTLEMENT_CRON_YAML, "utf8");

    expect(yaml).toMatch(/^name:\s*ta-monthly-settlement-draft$/m);
    expect(yaml).toMatch(/^schedule:\s*"5 0 1 \* \*"$/m);
    expect(yaml).toMatch(/^timeZone:\s*"Asia\/Bangkok"$/m);
    expect(yaml).toMatch(/^attemptDeadline:\s*"300s"$/m);
    expect(yaml).toContain('uri: "https://<FINANCE_SERVICE_URL>/v1/internal/settlement/auto-run"');
    expect(yaml).toMatch(/httpMethod:\s*POST/);
    expect(yaml).toContain('X-Internal-Key: "<INTERNAL_API_KEY>"');
    expect(yaml).toContain('body: "{}"');
    expect(yaml).toMatch(/retryCount:\s*3/);
    expect(yaml).toMatch(/minBackoffDuration:\s*"60s"/);
    expect(yaml).toMatch(/maxBackoffDuration:\s*"3600s"/);
    expect(yaml).toMatch(/maxDoublings:\s*5/);
    expect(yaml).not.toMatch(/\.run\.app/i);
  });

  it("ensures Cloud Monitoring scheduler alert regex covers ta-monthly-settlement-draft", () => {
    const monitoring = fs.readFileSync(MONITORING_SCRIPT, "utf8");
    const match = monitoring.match(/resource\.labels\.job_id=~"([^"]+)"/);
    expect(match).not.toBeNull();
    const regex = new RegExp(match![1]);
    expect(regex.test("ta-monthly-settlement-draft")).toBe(true);
    expect(regex.test("monthly-settlement-trigger")).toBe(false);
  });

  it("omits ta-monthly-settlement-draft by default during DRY_RUN=1 (opt-in safety)", async () => {
    const { stdout, payloads } = await runSchedulerDryRun({ INCLUDE_SETTLEMENT_CRON: "0" });

    expect(Object.keys(payloads).sort()).toEqual([
      "ta-book-payment-reminders",
      "ta-class-session-reminders",
      "ta-daily-dispute-sync",
      "ta-ticket-overdue-digest",
    ]);
    expect(payloads["ta-monthly-settlement-draft"]).toBeUndefined();
    expect(stdout).toContain("ta-monthly-settlement-draft skipped");
  }, 60_000);

  it("generates exact DRAFT-only Asia/Bangkok payload with zero leaked secrets when INCLUDE_SETTLEMENT_CRON=1", async () => {
    const { stdout, payloads } = await runSchedulerDryRun({ INCLUDE_SETTLEMENT_CRON: "1" });

    expect(Object.keys(payloads).sort()).toEqual([
      "ta-book-payment-reminders",
      "ta-class-session-reminders",
      "ta-daily-dispute-sync",
      "ta-monthly-settlement-draft",
      "ta-ticket-overdue-digest",
    ]);
    expect(stdout).toContain("ta-monthly-settlement-draft enabled");

    const settlementJob = payloads["ta-monthly-settlement-draft"];
    expect(settlementJob).toEqual({
      name: "projects/reading-advantage/locations/asia-southeast1/jobs/ta-monthly-settlement-draft",
      description:
        "Creates DRAFT monthly settlement preview on the 1st of each month (00:05 ICT) — never submits or approves",
      schedule: "5 0 1 * *",
      timeZone: "Asia/Bangkok",
      attemptDeadline: "300s",
      retryConfig: {
        retryCount: 3,
        minBackoffDuration: "60s",
        maxBackoffDuration: "3600s",
        maxDoublings: 5,
      },
      httpTarget: {
        uri: "https://finance-mlm-service.example.invalid/v1/internal/settlement/auto-run",
        httpMethod: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Key": "<read from Secret Manager at run time>",
        },
        body: Buffer.from("{}", "utf8").toString("base64"),
      },
    });

    // Cross-job invariants: every managed job uses ^ta-, Asia/Bangkok, placeholder key, and zero prod URLs
    for (const [jobId, job] of Object.entries(payloads)) {
      expect(jobId).toMatch(/^ta-/);
      expect(job.timeZone).toBe("Asia/Bangkok");
      expect(job.httpTarget.headers["X-Internal-Key"]).toBe("<read from Secret Manager at run time>");
      expect(job.httpTarget.uri).not.toMatch(/\.run\.app/i);
    }
  }, 60_000);
});
