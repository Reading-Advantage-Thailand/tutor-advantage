import crypto from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleTransferWebhook } from "./transferWebhookController";

const prisma = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
}));

vi.mock("@tutor-advantage/database", () => ({ prisma }));

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  };
}

describe("transfer webhook verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("OMISE_WEBHOOK_SECRET", "");
    vi.stubEnv("NODE_ENV", "staging");
    vi.stubEnv("ENABLE_DEV_ROUTES", "false");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("fails closed in staging when the webhook secret is missing", async () => {
    const req = {
      body: { id: "evt-1", key: "transfer.pay", data: { id: "trsf-1" } },
      headers: {},
    };
    const res = response();

    await handleTransferWebhook(req as never, res as never);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("allows unsigned local webhook tests only behind the explicit dev flag", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ENABLE_DEV_ROUTES", "true");
    prisma.$queryRaw.mockResolvedValue([{ transfer_status: "PENDING_TRANSFER" }]);

    const req = {
      body: { id: "evt-1", key: "transfer.pay", data: { id: "trsf-1" } },
      headers: {},
    };
    const res = response();

    await handleTransferWebhook(req as never, res as never);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(prisma.$executeRaw).toHaveBeenCalled();
  });

  it("accepts a correctly signed webhook", async () => {
    const payload = { id: "evt-1", key: "transfer.pay", data: { id: "trsf-1" } };
    const rawBody = JSON.stringify(payload);
    const timestamp = "1723950000";
    const secret = "c2VjcmV0";
    vi.stubEnv("OMISE_WEBHOOK_SECRET", secret);
    const signature = crypto
      .createHmac("sha256", Buffer.from(secret, "base64"))
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    prisma.$queryRaw.mockResolvedValue([{ transfer_status: "PENDING_TRANSFER" }]);

    const req = {
      body: payload,
      rawBody,
      headers: {
        "omise-signature": `sha256=${signature}`,
        "omise-signature-timestamp": timestamp,
      },
    };
    const res = response();

    await handleTransferWebhook(req as never, res as never);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(prisma.$executeRaw).toHaveBeenCalled();
  });

  it("rejects missing, array, truncated, or forged signature headers when secret is configured", async () => {
    const payload = { id: "evt-2", key: "transfer.pay", data: { id: "trsf-1" } };
    const rawBody = JSON.stringify(payload);
    const timestamp = "1723950000";
    const secret = "c2VjcmV0";
    vi.stubEnv("OMISE_WEBHOOK_SECRET", secret);
    const validSig = crypto
      .createHmac("sha256", Buffer.from(secret, "base64"))
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

    const badHeadersList: Array<Record<string, unknown>> = [
      { "omise-signature-timestamp": timestamp },
      { "omise-signature": `sha256=${validSig}` },
      { "omise-signature": [`sha256=${validSig}`], "omise-signature-timestamp": timestamp },
      { "omise-signature": `sha256=${validSig}`, "omise-signature-timestamp": [timestamp] },
      { "omise-signature": "sha256=deadbeef", "omise-signature-timestamp": timestamp },
      {
        "omise-signature": `sha256=${"0".repeat(validSig.length)}`,
        "omise-signature-timestamp": timestamp,
      },
      {
        "omise-signature": `sha256=${validSig}`,
        "omise-signature-timestamp": "1723950001",
      },
    ];

    for (const headers of badHeadersList) {
      const res = response();
      await handleTransferWebhook({ body: payload, rawBody, headers } as never, res as never);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.send).toHaveBeenCalledWith("Invalid webhook signature");
    }
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("accepts x-omise-signature fallback with rotated multi-signature header and JSON fallback body", async () => {
    const payload = { id: "evt-3", key: "transfer.send", data: { id: "trsf-rot" } };
    const timestamp = "1723950123";
    const secret = "c2VjcmV0";
    vi.stubEnv("OMISE_WEBHOOK_SECRET", secret);
    const validSig = crypto
      .createHmac("sha256", Buffer.from(secret, "base64"))
      .update(`${timestamp}.${JSON.stringify(payload)}`)
      .digest("hex");
    prisma.$queryRaw.mockResolvedValue([{ transfer_status: "CREATED" }]);

    const req = {
      body: payload,
      headers: {
        "x-omise-signature": `sha256=${"a".repeat(64)}, sha256=${validSig}`,
        "omise-signature-timestamp": timestamp,
      },
    };
    const res = response();

    await handleTransferWebhook(req as never, res as never);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith("OK");
    expect(prisma.$executeRaw).toHaveBeenCalledOnce();
  });
});

describe("transfer webhook lifecycle and idempotency", () => {
  const secret = "c2VjcmV0";
  const timestamp = "1723951000";

  function signedRequest(payload: Record<string, unknown>) {
    const rawBody = JSON.stringify(payload);
    const sig = crypto
      .createHmac("sha256", Buffer.from(secret, "base64"))
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    return {
      body: payload,
      rawBody,
      headers: {
        "omise-signature": `sha256=${sig}`,
        "omise-signature-timestamp": timestamp,
      },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("OMISE_WEBHOOK_SECRET", secret);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_ROUTES", "false");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("acks and ignores payloads missing event key or transfer id without querying DB", async () => {
    for (const payload of [
      { id: "evt-no-key", data: { id: "trsf-1" } },
      { id: "evt-no-id", key: "transfer.pay", data: {} },
    ]) {
      const res = response();
      await handleTransferWebhook(signedRequest(payload) as never, res as never);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.send).toHaveBeenCalledWith("Missing key or transfer id — ignored");
    }
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("acks and ignores unhandled event keys", async () => {
    const res = response();
    await handleTransferWebhook(
      signedRequest({ id: "evt-charge", key: "charge.complete", data: { id: "chrg-1" } }) as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith("Event 'charge.complete' not handled");
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("acks and ignores transfers not tracked in payout_documents", async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    const res = response();

    await handleTransferWebhook(
      signedRequest({ id: "evt-untracked", key: "transfer.create", data: { id: "trsf-unknown" } }) as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith("Transfer not tracked — ignored");
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it("prevents final PAID or TRANSFER_FAILED states from regressing on earlier lifecycle events", async () => {
    const regressions: Array<[string, string]> = [
      ["PAID", "transfer.create"],
      ["PAID", "transfer.send"],
      ["PAID", "transfer.fail"],
      ["TRANSFER_FAILED", "transfer.create"],
      ["TRANSFER_FAILED", "transfer.send"],
    ];

    for (const [currentStatus, key] of regressions) {
      prisma.$queryRaw.mockResolvedValueOnce([{ transfer_status: currentStatus }]);
      const res = response();

      await handleTransferWebhook(
        signedRequest({ id: `evt-${currentStatus}-${key}`, key, data: { id: "trsf-1" } }) as never,
        res as never,
      );

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.send).toHaveBeenCalledWith("Already in final state — skipped");
    }
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it("allows transfer.pay to promote TRANSFER_FAILED to PAID and prioritizes paid_at over sent_at", async () => {
    prisma.$queryRaw.mockResolvedValue([{ transfer_status: "TRANSFER_FAILED" }]);
    const paidAtIso = "2026-08-15T10:30:00.000Z";
    const sentAtIso = "2026-08-15T09:00:00.000Z";
    const res = response();

    await handleTransferWebhook(
      signedRequest({
        id: "evt-recover",
        key: "transfer.pay",
        data: { id: "trsf-1", paid_at: paidAtIso, sent_at: sentAtIso },
      }) as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith("OK");
    expect(prisma.$executeRaw).toHaveBeenCalledOnce();
    const callArgs = prisma.$executeRaw.mock.calls[0];
    expect(callArgs).toContain("PAID");
    expect(callArgs).toContainEqual(new Date(paidAtIso));
  });

  it("records failure details and falls back to sent_at on transfer.fail", async () => {
    prisma.$queryRaw.mockResolvedValue([{ transfer_status: "SENT" }]);
    const sentAtIso = "2026-08-15T09:00:00.000Z";
    const res = response();

    await handleTransferWebhook(
      signedRequest({
        id: "evt-fail",
        key: "transfer.fail",
        data: {
          id: "trsf-fail",
          failure_code: "bank_account_closed",
          failure_message: "Recipient bank account is closed",
          sent_at: sentAtIso,
        },
      }) as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(prisma.$executeRaw).toHaveBeenCalledOnce();
    const callArgs = prisma.$executeRaw.mock.calls[0];
    expect(callArgs).toContain("TRANSFER_FAILED");
    expect(callArgs).toContain("bank_account_closed");
    expect(callArgs).toContain("Recipient bank account is closed");
    expect(callArgs).toContainEqual(new Date(sentAtIso));
  });

  it("returns 500 when database processing fails", async () => {
    prisma.$queryRaw.mockRejectedValue(new Error("connection lost"));
    const res = response();

    await handleTransferWebhook(
      signedRequest({ id: "evt-err", key: "transfer.pay", data: { id: "trsf-1" } }) as never,
      res as never,
    );

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.send).toHaveBeenCalledWith("Webhook processing failed");
  });
});
