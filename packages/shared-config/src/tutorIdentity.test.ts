import { afterEach, describe, expect, it, vi } from "vitest";
import {
  calculateWithholdingAtRate,
  computeTutorVerificationStatus,
  documentExpiryWarnings,
  isExpired,
  isTutorApprovalStatus,
  isTutorApproved,
  isValidNationality,
  isValidPassportNumber,
  isValidThaiId,
  maskDocumentNumber,
  normalizePassportNumber,
  parseIsoDate,
  payoutDocumentBlock,
  requiredVerificationFields,
  whtRatePercentFor,
} from "./tutorIdentity";
import { decryptPii, encryptPii, isPiiEncryptionConfigured } from "./piiCrypto";
import { redactLogValue, redactSensitiveText } from "./middlewares/logger";

describe("Thai ID", () => {
  it("accepts a 13-digit ID with a valid check digit, with or without dashes", () => {
    expect(isValidThaiId("1101700230708")).toBe(true);
    expect(isValidThaiId("1-1017-00230-70-8")).toBe(true);
  });

  it("rejects a wrong check digit or wrong length", () => {
    expect(isValidThaiId("1101700230705")).toBe(false);
    expect(isValidThaiId("110170023070")).toBe(false);
    expect(isValidThaiId("0000000000000")).toBe(false);
    expect(isValidThaiId(undefined)).toBe(false);
  });
});

describe("passport", () => {
  it("allows 6–20 letters or digits after normalising case, spaces and dashes", () => {
    expect(normalizePassportNumber(" aa 123-456 ")).toBe("AA123456");
    expect(isValidPassportNumber("aa123456")).toBe(true);
    expect(isValidPassportNumber("A12345")).toBe(true);
    expect(isValidPassportNumber("A1234")).toBe(false);
    expect(isValidPassportNumber("A".repeat(21))).toBe(false);
    expect(isValidPassportNumber("AB12/456")).toBe(false);
  });

  it("validates nationality as a 2- or 3-letter code", () => {
    expect(isValidNationality("gb")).toBe(true);
    expect(isValidNationality("GBR")).toBe(true);
    expect(isValidNationality("United Kingdom")).toBe(false);
  });

  it("masks all but the last 4 characters", () => {
    expect(maskDocumentNumber("AA1234567")).toBe("•••••4567");
    expect(maskDocumentNumber(null)).toBeNull();
  });
});

describe("expiry", () => {
  it("parses only real YYYY-MM-DD dates", () => {
    expect(parseIsoDate("2027-02-28")?.toISOString()).toBe("2027-02-28T00:00:00.000Z");
    expect(parseIsoDate("2027-02-30")).toBeNull();
    expect(parseIsoDate("28/02/2027")).toBeNull();
  });

  it("treats a document as valid through its expiry day (Bangkok time)", () => {
    const expiry = new Date("2026-10-16T00:00:00.000Z");
    // 23:00 Bangkok on the expiry day
    expect(isExpired(expiry, new Date("2026-10-16T16:00:00.000Z"))).toBe(false);
    // 00:30 Bangkok the next day
    expect(isExpired(expiry, new Date("2026-10-16T17:30:00.000Z"))).toBe(true);
    expect(isExpired(null)).toBe(false);
  });
});

describe("verification requirements", () => {
  const verified = { status: "VERIFIED" };
  const base = { idCard: verified, bankBook: verified, address: verified, taxInfo: verified };

  it("needs a work permit only for passport holders teaching from Thailand", () => {
    expect(requiredVerificationFields({ idType: "THAI_ID" })).not.toContain("workPermit");
    expect(requiredVerificationFields({ idType: "PASSPORT", teachingLocation: "ABROAD" })).not.toContain("workPermit");
    expect(requiredVerificationFields({ idType: "PASSPORT", teachingLocation: "THAILAND" })).toContain("workPermit");
  });

  it("keeps Thai ID tutors VERIFIED with the original four fields", () => {
    expect(computeTutorVerificationStatus(base, {})).toBe("VERIFIED");
  });

  it("is not VERIFIED until the work permit is approved", () => {
    const user = { idType: "PASSPORT", teachingLocation: "THAILAND" };
    expect(computeTutorVerificationStatus(base, user)).toBe("UNVERIFIED");
    expect(computeTutorVerificationStatus({ ...base, workPermit: { status: "PENDING" } }, user)).toBe("PENDING");
    expect(computeTutorVerificationStatus({ ...base, workPermit: verified }, user)).toBe("VERIFIED");
  });
});

describe("payoutDocumentBlock", () => {
  const asOf = new Date("2026-10-16T05:00:00.000Z");
  const future = new Date("2027-01-01");
  const past = new Date("2026-01-01");

  it("never blocks Thai ID tutors", () => {
    expect(payoutDocumentBlock({ idType: "THAI_ID" }, asOf)).toBeNull();
    expect(payoutDocumentBlock({}, asOf)).toBeNull();
  });

  it("blocks on an expired passport or work permit", () => {
    expect(payoutDocumentBlock({ idType: "PASSPORT", teachingLocation: "ABROAD", passportExpiresOn: past }, asOf)).toBe("PASSPORT_EXPIRED");
    expect(
      payoutDocumentBlock({ idType: "PASSPORT", teachingLocation: "THAILAND", passportExpiresOn: future, workPermitExpiresOn: past }, asOf),
    ).toBe("WORK_PERMIT_EXPIRED");
    expect(
      payoutDocumentBlock({ idType: "PASSPORT", teachingLocation: "THAILAND", passportExpiresOn: future }, asOf),
    ).toBe("WORK_PERMIT_MISSING");
    expect(
      payoutDocumentBlock({ idType: "PASSPORT", teachingLocation: "THAILAND", passportExpiresOn: future, workPermitExpiresOn: future }, asOf),
    ).toBeNull();
  });
});

describe("documentExpiryWarnings", () => {
  const foreign = { idType: "PASSPORT", teachingLocation: "ABROAD" };
  const inThailand = { idType: "PASSPORT", teachingLocation: "THAILAND" };

  it("never warns Thai ID tutors", () => {
    const asOf = new Date("2026-11-04T05:00:00.000Z");
    expect(documentExpiryWarnings({ idType: "THAI_ID", passportExpiresOn: "2026-11-10" }, asOf)).toEqual([]);
    expect(documentExpiryWarnings({}, asOf)).toEqual([]);
  });

  it("counts days by Bangkok calendar day", () => {
    const user = { ...foreign, passportExpiresOn: new Date("2026-11-05") };
    // 16:59Z is 23:59 on 4 Nov in Bangkok; 17:00Z is already 5 Nov.
    expect(documentExpiryWarnings(user, new Date("2026-11-04T16:59:59.000Z"))).toEqual([
      { document: "PASSPORT", expiresOn: "2026-11-05", daysLeft: 1 },
    ]);
    expect(documentExpiryWarnings(user, new Date("2026-11-04T17:00:00.000Z"))).toEqual([
      { document: "PASSPORT", expiresOn: "2026-11-05", daysLeft: 0 },
    ]);
    // The next Bangkok day the passport has expired: payoutDocumentBlock takes over.
    expect(documentExpiryWarnings(user, new Date("2026-11-05T17:00:00.000Z"))).toEqual([]);
    expect(payoutDocumentBlock(user, new Date("2026-11-05T17:00:00.000Z"))).toBe("PASSPORT_EXPIRED");
  });

  it("includes exactly withinDays and excludes one day more", () => {
    const asOf = new Date("2026-11-04T05:00:00.000Z");
    expect(documentExpiryWarnings({ ...foreign, passportExpiresOn: "2026-12-04" }, asOf)).toEqual([
      { document: "PASSPORT", expiresOn: "2026-12-04", daysLeft: 30 },
    ]);
    expect(documentExpiryWarnings({ ...foreign, passportExpiresOn: "2026-12-05" }, asOf)).toEqual([]);
    expect(documentExpiryWarnings({ ...foreign, passportExpiresOn: "2026-12-05" }, asOf, 31)).toHaveLength(1);
  });

  it("checks the work permit only when one is required", () => {
    const asOf = new Date("2026-11-04T05:00:00.000Z");
    const docs = { passportExpiresOn: "2027-06-01", workPermitExpiresOn: "2026-11-20" };
    expect(documentExpiryWarnings({ ...foreign, ...docs }, asOf)).toEqual([]);
    expect(documentExpiryWarnings({ ...inThailand, ...docs }, asOf)).toEqual([
      { document: "WORK_PERMIT", expiresOn: "2026-11-20", daysLeft: 16 },
    ]);
    expect(
      documentExpiryWarnings({ ...inThailand, passportExpiresOn: "2026-11-10", workPermitExpiresOn: "2026-11-20" }, asOf),
    ).toEqual([
      { document: "PASSPORT", expiresOn: "2026-11-10", daysLeft: 6 },
      { document: "WORK_PERMIT", expiresOn: "2026-11-20", daysLeft: 16 },
    ]);
  });

  it("skips missing or already expired documents", () => {
    const asOf = new Date("2026-11-04T05:00:00.000Z");
    expect(documentExpiryWarnings({ ...inThailand }, asOf)).toEqual([]);
    expect(
      documentExpiryWarnings({ ...inThailand, passportExpiresOn: "2026-11-03", workPermitExpiresOn: "2026-11-04" }, asOf),
    ).toEqual([{ document: "WORK_PERMIT", expiresOn: "2026-11-04", daysLeft: 0 }]);
  });
});

describe("withholding", () => {
  it("uses 3% for residents and 15% for non-residents", () => {
    expect(whtRatePercentFor("RESIDENT")).toBe(3);
    expect(whtRatePercentFor("NON_RESIDENT")).toBe(15);
    expect(whtRatePercentFor(undefined)).toBe(3);
    expect(calculateWithholdingAtRate(10_000n, 15)).toEqual({
      grossPayoutMinor: 10_000n,
      withholdingTaxMinor: 1_500n,
      netPayoutMinor: 8_500n,
    });
  });
});

describe("piiCrypto", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("round-trips with a random IV and refuses without a key", () => {
    vi.stubEnv("PII_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const a = encryptPii("AA1234567");
    const b = encryptPii("AA1234567");
    expect(a).not.toBe(b);
    expect(a).not.toContain("AA1234567");
    expect(decryptPii(a)).toBe("AA1234567");

    vi.stubEnv("PII_ENCRYPTION_KEY", "");
    expect(isPiiEncryptionConfigured()).toBe(false);
    expect(() => encryptPii("x")).toThrow();
  });

  it("detects tampering", () => {
    vi.stubEnv("PII_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const [v, iv, tag, data] = encryptPii("AA1234567").split(":");
    const flipped = Buffer.from(data, "base64");
    flipped[0] ^= 1;
    expect(() => decryptPii([v, iv, tag, flipped.toString("base64")].join(":"))).toThrow();
  });
});

describe("log redaction", () => {
  it("hides passport numbers in structured fields and free text", () => {
    expect(redactLogValue({ passportNumber: "AA1234567" })).toEqual({ passportNumber: "[REDACTED]" });
    expect(redactLogValue({ nationalId: "1101700230708" })).toEqual({ nationalId: "[REDACTED]" });
    expect(redactSensitiveText("bad passport AA1234567 given")).toBe("bad passport [REDACTED_DOCUMENT_NUMBER] given");
  });
});

describe("tutor approval", () => {
  it("recognizes valid tutor approval statuses", () => {
    expect(isTutorApprovalStatus("PENDING")).toBe(true);
    expect(isTutorApprovalStatus("APPROVED")).toBe(true);
    expect(isTutorApprovalStatus("REJECTED")).toBe(true);
    expect(isTutorApprovalStatus("UNVERIFIED")).toBe(false);
    expect(isTutorApprovalStatus(null)).toBe(false);
  });

  it("allows only active APPROVED tutors", () => {
    expect(isTutorApproved({ role: "TUTOR", isActive: true, tutorApprovalStatus: "APPROVED" })).toBe(true);
    expect(isTutorApproved({ role: "TUTOR", tutorApprovalStatus: "APPROVED" })).toBe(true);
    expect(isTutorApproved({ role: "TUTOR", isActive: false, tutorApprovalStatus: "APPROVED" })).toBe(false);
    expect(isTutorApproved({ role: "TUTOR", isActive: true, tutorApprovalStatus: "PENDING" })).toBe(false);
    expect(isTutorApproved({ role: "TUTOR", isActive: true, tutorApprovalStatus: "REJECTED" })).toBe(false);
    expect(isTutorApproved({ role: "STUDENT", isActive: true, tutorApprovalStatus: "APPROVED" })).toBe(false);
    expect(isTutorApproved(null)).toBe(false);
  });
});
