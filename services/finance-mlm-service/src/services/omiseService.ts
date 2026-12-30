type OmiseChargeStatus =
  | "failed"
  | "expired"
  | "pending"
  | "reversed"
  | "successful";

export type OmiseCharge = {
  id: string;
  amount: number;
  currency: string;
  status: OmiseChargeStatus;
  paid: boolean;
  ref_id?: string | null;
  expires_at?: string | null;
  metadata?: Record<string, string>;
  authorize_uri?: string | null;
  failure_code?: string | null;
  failure_message?: string | null;
  /** Total refunded so far, in satang. */
  refunded_amount?: number | null;
  /** "3DS" or "PASSKEY" when the cardholder was authenticated; absent otherwise. */
  authenticated_by?: string | null;
  card?: {
    id?: string;
    fingerprint?: string | null;
    brand?: string | null;
    bank?: string | null;
    country?: string | null;
    last_digits?: string | null;
  } | null;
  source?: {
    id?: string;
    scannable_code?: {
      image?: {
        download_uri?: string;
      };
    };
  } | null;
};

export class OmiseApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "OmiseApiError";
  }
}

/** Omise returns either an id string or an expanded object for references. */
export type OmiseRef = string | { id?: string | null } | null | undefined;

export function omiseRefId(ref: OmiseRef): string | null {
  if (typeof ref === "string") return ref.trim() || null;
  if (ref && typeof ref === "object" && typeof ref.id === "string") return ref.id.trim() || null;
  return null;
}

export type OmiseDisputeStatus = "open" | "pending" | "won" | "lost" | "closed";

export type OmiseDispute = {
  object?: "dispute";
  id: string;
  amount: number;
  currency: string;
  status: OmiseDisputeStatus | string;
  charge: OmiseRef;
  reason_code?: string | null;
  reason_message?: string | null;
  created_at?: string | null;
  closed_at?: string | null;
  metadata?: Record<string, string>;
};

export type OmiseRefund = {
  object?: "refund";
  id: string;
  amount: number;
  currency: string;
  charge: OmiseRef;
  status?: string | null;
  voided?: boolean;
  created_at?: string | null;
  metadata?: Record<string, string>;
};

export type OmiseToken = {
  id: string;
  used?: boolean;
  card?: { fingerprint?: string | null; brand?: string | null; country?: string | null } | null;
};

type OmiseList<T> = { object?: "list"; data?: T[]; total?: number; offset?: number; limit?: number };

export type OmiseTransfer = {
  id: string;
  amount: number;
  paid: boolean;
  paid_at?: string | null;
  sent: boolean;
  sent_at?: string | null;
  sendable: boolean;
  failure_code?: string | null;
  failure_message?: string | null;
  recipient?: string | null;
  metadata?: Record<string, string>;
};

type CreateChargeInput = {
  amount: number;
  currency: string;
  description: string;
  paymentIntentId: string;
  enrollmentId: string;
  studentUserId: string;
  returnUri: string;
  method: "promptpay" | "card";
  cardToken?: string;
  ip?: string;
  /** Unique per-attempt reference ID sent as Omise `ref_id` for charge idempotency. */
  refId?: string;
  /** UTC expiration timestamp for PromptPay QR codes (must be <= 24h from creation). */
  expiresAt?: Date | string;
};

type CreateTransferInput = {
  amount: number;
  recipient: string;
  metadata?: Record<string, string>;
  failFast?: boolean;
  idempotencyKey?: string;
};

const OMISE_API_BASE_URL = process.env.OMISE_API_BASE_URL || "https://api.omise.co";
const OMISE_VAULT_BASE_URL = process.env.OMISE_VAULT_BASE_URL || "https://vault.omise.co";

function toOmiseUtcTimestamp(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function getOmisePublicKey() {
  return process.env.OMISE_PUBLIC_KEY || "";
}

export function isOmiseConfigured() {
  return Boolean(process.env.OMISE_PRIVATE_KEY && process.env.OMISE_PUBLIC_KEY);
}

/**
 * Automatic Omise tutor transfers on settlement approval are opt-in and off by
 * default, independent of whether Omise keys are configured for student charges.
 */
export function isOmiseAutoPayoutsEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.OMISE_AUTO_PAYOUTS_ENABLED === "true";
}

export async function createOmiseCharge(input: CreateChargeInput) {
  const params = new URLSearchParams();
  params.set("amount", String(input.amount));
  params.set("currency", input.currency.toLowerCase());
  params.set("description", input.description);
  params.set("return_uri", input.returnUri);
  params.set("metadata[paymentIntentId]", input.paymentIntentId);
  params.set("metadata[enrollmentId]", input.enrollmentId);
  params.set("metadata[studentUserId]", input.studentUserId);
  params.set("metadata[method]", input.method);

  if (input.refId) {
    params.set("ref_id", input.refId);
  }

  if (input.ip) {
    params.set("ip", input.ip);
  }

  if (input.method === "card") {
    if (!input.cardToken) {
      throw new Error("OMISE_CARD_TOKEN_REQUIRED");
    }
    params.set("card", input.cardToken);
  } else {
    params.set("source[type]", "promptpay");
    params.set("source[amount]", String(input.amount));
    params.set("source[currency]", input.currency.toLowerCase());
    params.set("source[qr_settings][image_type]", "png");
    if (input.expiresAt) {
      params.set("expires_at", toOmiseUtcTimestamp(input.expiresAt));
    }
  }

  return omiseRequest<OmiseCharge>("/charges", {
    method: "POST",
    body: params,
  });
}

export async function retrieveOmiseCharge(chargeId: string) {
  return omiseRequest<OmiseCharge>(`/charges/${encodeURIComponent(chargeId)}`, {
    method: "GET",
  });
}

/**
 * Looks up an already-created charge on Omise by `ref_id` or `metadata.paymentIntentId`
 * when a previous charge request had an unknown outcome (lost response or failed save).
 */
export async function findOmiseChargeByRef(
  refId: string,
  paymentIntentId: string,
  createdAfter?: Date,
): Promise<OmiseCharge | null> {
  const from = createdAfter
    ? new Date(createdAfter.getTime() - 5 * 60 * 1000)
    : new Date(Date.now() - 24 * 60 * 60 * 1000);
  const limit = 100;
  const maxPages = 5;

  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({
      from: from.toISOString(),
      limit: String(limit),
      offset: String(page * limit),
      order: "reverse_chronological",
    });
    const payload = await omiseRequest<OmiseList<OmiseCharge> | OmiseCharge[]>(
      `/charges?${params.toString()}`,
      { method: "GET" },
    );
    const data = Array.isArray(payload) ? payload : payload.data ?? [];
    const matched = data.find(
      (charge) =>
        (refId && charge.ref_id === refId) ||
        charge.metadata?.paymentIntentId === paymentIntentId,
    );
    if (matched) return matched;
    const total = Array.isArray(payload) ? data.length : payload.total ?? data.length;
    if (data.length < limit || (page + 1) * limit >= total) break;
  }

  return null;
}

export async function retrieveOmiseDispute(disputeId: string) {
  return omiseRequest<OmiseDispute>(`/disputes/${encodeURIComponent(disputeId)}`, {
    method: "GET",
  });
}

/**
 * Reads a card token before charging it (vault API, public key) so the card
 * fingerprint can be checked first. The token stays usable afterwards.
 */
export async function retrieveOmiseToken(tokenId: string): Promise<OmiseToken> {
  const publicKey = process.env.OMISE_PUBLIC_KEY;
  if (!publicKey) throw new Error("OMISE_PUBLIC_KEY_NOT_CONFIGURED");
  const response = await fetch(
    `${OMISE_VAULT_BASE_URL}/tokens/${encodeURIComponent(tokenId)}`,
    {
      method: "GET",
      headers: { Authorization: `Basic ${Buffer.from(`${publicKey}:`).toString("base64")}` },
    },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.message || payload?.code || `Omise token request failed with status ${response.status}`);
  }
  return payload as OmiseToken;
}

async function listAll<T>(path: string, from: Date, maxPages = 20): Promise<T[]> {
  const items: T[] = [];
  const limit = 100;
  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({
      from: from.toISOString(),
      limit: String(limit),
      offset: String(page * limit),
      order: "chronological",
    });
    const payload = await omiseRequest<OmiseList<T> | T[]>(`${path}?${params.toString()}`, {
      method: "GET",
    });
    const data = Array.isArray(payload) ? payload : payload.data ?? [];
    items.push(...data);
    const total = Array.isArray(payload) ? data.length : payload.total ?? data.length;
    if (data.length < limit || items.length >= total) break;
  }
  return items;
}

/** Disputes created since `from` (all statuses). */
export async function listOmiseDisputes(from: Date) {
  return listAll<OmiseDispute>("/disputes", from);
}

/** Refunds created since `from`. */
export async function listOmiseRefunds(from: Date) {
  return listAll<OmiseRefund>("/refunds", from);
}

type CreateRecipientInput = {
  name: string;
  email?: string;
  bankAccountBrand: string;
  bankAccountNumber: string;
  bankAccountName: string;
};

export type OmiseRecipient = {
  id: string;
  name: string;
  verified: boolean;
  active: boolean;
  bank_account?: {
    brand: string;
    last_digits: string;
    name: string;
  };
};

export async function createOmiseRecipient(input: CreateRecipientInput): Promise<OmiseRecipient> {
  const params = new URLSearchParams();
  params.set("name", input.name);
  if (input.email) params.set("email", input.email);
  params.set("type", "individual");
  params.set("bank_account[brand]", input.bankAccountBrand);
  params.set("bank_account[number]", input.bankAccountNumber);
  params.set("bank_account[name]", input.bankAccountName);

  return omiseRequest<OmiseRecipient>("/recipients", {
    method: "POST",
    body: params,
  });
}

/**
 * Creates an Omise transfer. Note: Omise's Transfers API does not document
 * server-side `Idempotency-Key` deduplication, so callers must enforce
 * single-flight DB claims and reconcile via `listOmiseTransfers()` before retrying.
 */
export async function createOmiseTransfer(input: CreateTransferInput) {
  const params = new URLSearchParams();
  params.set("amount", String(input.amount));
  params.set("recipient", input.recipient);
  params.set("fail_fast", String(input.failFast ?? true));

  for (const [key, value] of Object.entries(input.metadata ?? {})) {
    params.set(`metadata[${key}]`, value);
  }

  return omiseRequest<OmiseTransfer>("/transfers", {
    method: "POST",
    body: params,
    headers: input.idempotencyKey
      ? { "Idempotency-Key": input.idempotencyKey }
      : undefined,
  });
}

export async function listOmiseTransfers(maxPages = 5) {
  const items: OmiseTransfer[] = [];
  const limit = 100;
  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(page * limit),
      order: "reverse_chronological",
    });
    const payload = await omiseRequest<OmiseList<OmiseTransfer> | OmiseTransfer[]>(
      `/transfers?${params.toString()}`,
      { method: "GET" },
    );
    const data = Array.isArray(payload) ? payload : payload.data ?? [];
    items.push(...data);
    const total = Array.isArray(payload) ? data.length : payload.total ?? data.length;
    if (data.length < limit || items.length >= total) break;
  }
  return items;
}

export async function retrieveOmiseTransfer(transferId: string) {
  return omiseRequest<OmiseTransfer>(`/transfers/${encodeURIComponent(transferId)}`, {
    method: "GET",
  });
}

export async function downloadOmiseDocumentAsDataUri(downloadUri: string) {
  const secretKey = process.env.OMISE_PRIVATE_KEY;
  if (!secretKey) {
    throw new Error("OMISE_PRIVATE_KEY_NOT_CONFIGURED");
  }

  const url = new URL(downloadUri);
  const expectedHost = new URL(OMISE_API_BASE_URL).host;
  if (url.host !== expectedHost || !url.pathname.startsWith("/charges/")) {
    throw new Error("INVALID_OMISE_DOCUMENT_URL");
  }

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Could not download Omise document: ${response.status}`);
  }

  const contentType = response.headers.get("content-type") || "image/svg+xml";
  const bytes = Buffer.from(await response.arrayBuffer());
  return `data:${contentType};base64,${bytes.toString("base64")}`;
}

async function omiseRequest<T>(path: string, init: RequestInit): Promise<T> {
  const secretKey = process.env.OMISE_PRIVATE_KEY;
  if (!secretKey) {
    throw new Error("OMISE_PRIVATE_KEY_NOT_CONFIGURED");
  }

  const response = await fetch(`${OMISE_API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...init.headers,
    },
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload?.message ||
      payload?.code ||
      `Omise API request failed with status ${response.status}`;
    throw new OmiseApiError(message, response.status, typeof payload?.code === "string" ? payload.code : undefined);
  }

  return payload as T;
}
