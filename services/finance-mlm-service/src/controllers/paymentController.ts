import {
  CONSENT_STATUS_GRANTED,
  GUARDIAN_CONSENT_TYPE,
  isTutorApproved,
  isUnderGuardianAge,
  areDevRoutesEnabled,
  logger,
  storytimeSaleClosed,
} from "@tutor-advantage/shared-config";
import { Request, Response } from "express";
import { prisma } from "@tutor-advantage/database";
import type { Prisma } from "@tutor-advantage/database";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import crypto from "crypto";
import { buildReceiptNumber } from "../services/taxService";
import { isOmiseIntent } from "../services/paymentMethods";
import {
  createOmiseCharge,
  downloadOmiseDocumentAsDataUri,
  findOmiseChargeByRef,
  getOmisePublicKey,
  isOmiseConfigured,
  OmiseApiError,
  retrieveOmiseCharge,
  retrieveOmiseToken,
  type OmiseCharge,
} from "../services/omiseService";
import {
  applyRefundedCharge,
  classifyOmiseEvent,
  handleDisputeOrRefundEvent,
  retrieveAndVerifyOmiseCharge,
} from "../services/paymentRiskService";
import { checkCardPaymentRisk, recordCardChargeSignals } from "../services/fraudRules";

// Kept here for existing importers (reconciliation, tests).
export { retrieveAndVerifyOmiseCharge };

/** A payment that already took the money (a new charge must not be made). */
const PAID_INTENT_STATUSES = ["SUCCESS", "DISPUTED"];
/** Final money states a late provider notification must never undo. */
const SETTLED_NEGATIVE_STATUSES = [
  "REFUNDED",
  "CHARGEBACKED",
  "DISPUTED",
  "DUPLICATE_REFUND_REQUIRED",
];

/**
 * PromptPay QR codes must expire strictly before the 30-minute enrollment hold
 * ends, so a student cannot pay an expired hold's QR after re-enrolling.
 */
const PROMPTPAY_EXPIRY_BUFFER_MS = 2 * 60 * 1000;
const MIN_PROMPTPAY_HOLD_REMAINING_MS = 60 * 1000;
const DEFAULT_PROMPTPAY_TTL_MINUTES = 25;

/** Unique per-intent idempotency reference sent to Omise as `ref_id`. */
export function getChargeRefId(paymentIntentId: string) {
  return paymentIntentId;
}

/**
 * Computes the UTC expiration timestamp for a PromptPay QR code.
 * Always expires before `holdExpiresAt` (returning null if the hold has expired
 * or has too little time remaining for a safe QR payment).
 */
export function computePromptPayExpiresAt(
  holdExpiresAt: Date | null | undefined,
  now: Date = new Date(),
): Date | null {
  if (!holdExpiresAt) {
    return new Date(now.getTime() + DEFAULT_PROMPTPAY_TTL_MINUTES * 60 * 1000);
  }
  const remainingMs = holdExpiresAt.getTime() - now.getTime();
  if (remainingMs <= MIN_PROMPTPAY_HOLD_REMAINING_MS) {
    return null;
  }
  const bufferMs = Math.min(
    PROMPTPAY_EXPIRY_BUFFER_MS,
    Math.floor(remainingMs / 3),
  );
  return new Date(holdExpiresAt.getTime() - bufferMs);
}

async function persistChargeOnIntent(params: {
  intent: {
    paymentIntentId: string;
    method: string;
    studentUserId: string;
  };
  charge: OmiseCharge;
  cardFingerprint?: string | null;
  tutorUserId?: string | null;
}) {
  const { intent, charge, cardFingerprint = null, tutorUserId = null } = params;
  const chargeFingerprint = charge.card?.fingerprint ?? cardFingerprint;
  const updatedIntent = await prisma.paymentIntent.update({
    where: { paymentIntentId: intent.paymentIntentId },
    data: {
      providerRef: charge.id,
      status: isTerminalChargeStatus(charge.status) ? "FAILED" : "PENDING",
      ...(chargeFingerprint ? { cardFingerprint: chargeFingerprint } : {}),
    },
  });

  if (intent.method === "card") {
    await recordCardChargeSignals({
      tutorUserId,
      studentUserId: intent.studentUserId,
      paymentIntentId: intent.paymentIntentId,
      charge,
    });
  }

  try {
    await prisma.paymentEvent.create({
      data: {
        paymentIntentId: intent.paymentIntentId,
        providerEventId: `local:${charge.id}:create`,
        eventType: "omise.charge.create",
        rawPayload: charge as any,
        occurredAt: new Date(),
      },
    });
  } catch (eventErr) {
    if ((eventErr as { code?: string })?.code !== "P2002") {
      throw eventErr;
    }
  }

  const finalIntent = (charge.paid || charge.status === "successful")
    ? await fulfillPaymentIntent(intent.paymentIntentId, charge.id)
    : isTerminalChargeStatus(charge.status)
      ? await markPaymentIntentFailed(intent.paymentIntentId, charge.id)
      : updatedIntent;

  return finalIntent;
}

async function reconcilePendingIntentWithoutProviderRef(
  intent: {
    paymentIntentId: string;
    method: string;
    studentUserId: string;
    createdAt: Date;
  },
  tutorUserId: string | null,
) {
  let existingCharge: OmiseCharge | null = null;
  try {
    existingCharge = await findOmiseChargeByRef(
      getChargeRefId(intent.paymentIntentId),
      intent.paymentIntentId,
      intent.createdAt,
    );
  } catch (error) {
    logger.warn(
      "Could not look up existing Omise charge for pending intent without providerRef:",
      error,
    );
    return null;
  }

  if (!existingCharge) {
    return null;
  }

  const recoveredIntent = await persistChargeOnIntent({
    intent,
    charge: existingCharge,
    tutorUserId,
  });

  return {
    intent: recoveredIntent,
    checkout: buildCheckoutDetailsFromCharge(existingCharge),
  };
}

export async function createPaymentIntent(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.user?.userId;
    const {
      enrollmentId,
      enrollmentPackageId,
      amountSatang,
      method = "promptpay",
      omiseToken,
      returnUri,
    } = req.body;
    const idempotencyKey =
      req.body.idempotencyKey ||
      req.headers["idempotency-key"] ||
      req.headers["x-idempotency-key"];

    if (!userId) {
      return res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "User ID missing from token",
          requestId: req.id,
        },
      });
    }

    if (!enrollmentId || typeof amountSatang !== "number") {
      return res.status(400).json({
        error: {
          code: "BAD_REQUEST",
          message: "enrollmentId and amountSatang (as number) are required",
          requestId: req.id,
        },
      });
    }

    const enrollment = await prisma.enrollment.findUnique({
      where: { enrollmentId },
      include: { class: { include: { book: { select: { bookCode: true } } } } },
    });

    if (!enrollment) {
      return res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "Enrollment not found",
          requestId: req.id,
        },
      });
    }

    if (enrollment.studentUserId !== userId) {
      return res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "Cannot create payment intent for someone else's enrollment",
          requestId: req.id,
        },
      });
    }

    const enrollmentPackage = enrollmentPackageId
      ? await prisma.enrollmentPackage.findUnique({
          where: { enrollmentPackageId },
          include: { classBookCycle: { include: { book: { select: { bookCode: true } } } } },
        })
      : null;

    if (enrollmentPackageId && !enrollmentPackage) {
      return res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "Enrollment package not found",
          requestId: req.id,
        },
      });
    }

    if (
      enrollmentPackage &&
      (enrollmentPackage.enrollmentId !== enrollment.enrollmentId ||
        enrollmentPackage.studentUserId !== userId)
    ) {
      return res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "Cannot create payment intent for someone else's package",
          requestId: req.id,
        },
      });
    }

    if (storytimeSaleClosed(enrollmentPackage ? enrollmentPackage.classBookCycle.book?.bookCode : enrollment.class.book?.bookCode)) {
      return res.status(403).json({ error: { code: "BOOK_UNAVAILABLE", message: "This unit is closed for enrollment", requestId: req.id } });
    }

    if (!enrollmentPackage && enrollment.status !== "PENDING_PAYMENT") {
      return res.status(400).json({
        error: {
          code: "INVALID_STATUS",
          message: "Enrollment is not in PENDING_PAYMENT status",
          requestId: req.id,
        },
      });
    }

    if (enrollmentPackage && enrollmentPackage.status !== "PENDING_PAYMENT") {
      return res.status(400).json({
        error: {
          code: "INVALID_STATUS",
          message: "Enrollment package is not in PENDING_PAYMENT status",
          requestId: req.id,
        },
      });
    }

    // Amount must be an integer represented in Satang
    if (!Number.isSafeInteger(amountSatang)) {
      return res.status(400).json({
        error: {
          code: "INVALID_AMOUNT",
          message: "amountSatang must be a safe integer",
          requestId: req.id,
        },
      });
    }

    const expectedAmount = enrollmentPackage
      ? enrollmentPackage.classBookCycle.packagePriceMinor
      : enrollment.class.packagePriceMinor;

    if (BigInt(amountSatang) !== expectedAmount) {
      return res.status(400).json({
        error: {
          code: "INVALID_AMOUNT",
          message: "amountSatang must match the package price",
          requestId: req.id,
        },
      });
    }

    const guardianGate = await getPaymentGuardianGate(userId);
    if (guardianGate) {
      return res.status(guardianGate.status).json({
        error: {
          code: guardianGate.code,
          message: guardianGate.message,
          requestId: req.id,
        },
      });
    }

    const classTutor = enrollment.class.tutorUserId
      ? await prisma.user.findUnique({
          where: { userId: enrollment.class.tutorUserId },
          select: { role: true, isActive: true, tutorApprovalStatus: true },
        })
      : null;
    if (!isTutorApproved(classTutor)) {
      return res.status(403).json({
        error: {
          code: "TUTOR_NOT_APPROVED",
          message: "Class tutor is not approved to accept enrollments",
          requestId: req.id,
        },
      });
    }

    if (amountSatang <= 0) {
      return res.status(400).json({
        error: {
          code: "INVALID_AMOUNT",
          message: "amountSatang must be greater than zero",
          requestId: req.id,
        },
      });
    }

    if (!["promptpay", "card"].includes(method)) {
      return res.status(400).json({
        error: {
          code: "INVALID_METHOD",
          message: "method must be promptpay or card",
          requestId: req.id,
        },
      });
    }

    if (!isOmiseConfigured()) {
      return res.status(503).json({
        error: {
          code: "PAYMENT_GATEWAY_NOT_CONFIGURED",
          message: "Omise public/private keys are not configured",
          requestId: req.id,
        },
      });
    }

    if (method === "card" && typeof omiseToken !== "string") {
      return res.status(400).json({
        error: {
          code: "OMISE_TOKEN_REQUIRED",
          message: "omiseToken is required for card payments",
          requestId: req.id,
        },
      });
    }

    if (idempotencyKey && typeof idempotencyKey !== "string") {
      return res.status(400).json({
        error: {
          code: "INVALID_IDEMPOTENCY_KEY",
          message: "Idempotency key must be a string",
          requestId: req.id,
        },
      });
    }

    const tutorUserId = enrollment.class?.tutorUserId ?? null;

    if (idempotencyKey) {
      const existingByKey = await prisma.paymentIntent.findUnique({
        where: { idempotencyKey },
      });

      if (existingByKey) {
        const requestMatches =
          existingByKey.studentUserId === userId &&
          existingByKey.enrollmentId === enrollmentId &&
          (existingByKey.enrollmentPackageId ?? null) === (enrollmentPackageId ?? null) &&
          existingByKey.amountMinor === BigInt(amountSatang) &&
          existingByKey.currency === "THB" &&
          existingByKey.method === method;

        // Idempotency keys are not bearer tokens. A key reused by another
        // student, or with different payment parameters, must not reveal the
        // original intent, charge, checkout URL, or status.
        if (!requestMatches) {
          return res.status(409).json({
            error: {
              code: "IDEMPOTENCY_KEY_REUSED",
              message: "Idempotency key is already bound to another payment request",
              requestId: req.id,
            },
          });
        }

        if (existingByKey.providerRef) {
          const checkout = await buildCheckoutDetails(existingByKey);
          return res.status(200).json({
            message: "Existing payment intent returned by idempotency key",
            intent: serializePaymentIntent(existingByKey),
            checkout,
          });
        }

        if (existingByKey.status === "PENDING") {
          const recovered = await reconcilePendingIntentWithoutProviderRef(
            existingByKey,
            tutorUserId,
          );
          if (recovered) {
            return res.status(200).json({
              message: "Existing payment intent recovered",
              intent: serializePaymentIntent(recovered.intent),
              checkout: recovered.checkout,
            });
          }
          return res.status(409).json({
            error: {
              code: "PAYMENT_IN_PROGRESS",
              message: "A payment request with this idempotency key is already in progress",
              requestId: req.id,
            },
          });
        }
      }
    }

    const existingIntent = await prisma.paymentIntent.findFirst({
      where: {
        enrollmentId,
        enrollmentPackageId: enrollmentPackageId || null,
        studentUserId: userId,
        status: { in: ["PENDING", ...PAID_INTENT_STATUSES] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingIntent && PAID_INTENT_STATUSES.includes(existingIntent.status)) {
      return res.status(409).json({
        error: {
          code: "PAYMENT_ALREADY_COMPLETED",
          message: "This enrollment already has a successful payment",
          requestId: req.id,
        },
      });
    }

    if (existingIntent && existingIntent.method !== method) {
      return res.status(409).json({
        error: {
          code: "PAYMENT_IN_PROGRESS",
          message: "Another payment method is already in progress for this enrollment",
          requestId: req.id,
        },
      });
    }

    if (existingIntent?.providerRef) {
      const checkout = await buildCheckoutDetails(existingIntent);
      return res.status(200).json({
        message: "Existing pending payment intent returned",
        intent: serializePaymentIntent(existingIntent),
        checkout,
      });
    }

    // A pending intent without providerRef means another request already saved
    // the attempt before calling Omise (in flight, lost response, or failed save).
    // Look up the charge on Omise instead of issuing a second charge.
    if (existingIntent) {
      const recovered = await reconcilePendingIntentWithoutProviderRef(
        existingIntent,
        tutorUserId,
      );
      if (recovered) {
        return res.status(200).json({
          message: "Existing pending payment intent recovered",
          intent: serializePaymentIntent(recovered.intent),
          checkout: recovered.checkout,
        });
      }
      return res.status(409).json({
        error: {
          code: "PAYMENT_IN_PROGRESS",
          message: "A payment attempt is already in progress for this enrollment",
          requestId: req.id,
        },
      });
    }

    // A pending provider charge may have been marked FAILED by an earlier
    // webhook. Reconcile it before allowing another intent for this target.
    const failedIntent = await prisma.paymentIntent.findFirst({
      where: {
        enrollmentId,
        enrollmentPackageId: enrollmentPackageId || null,
        studentUserId: userId,
        status: "FAILED",
        providerRef: { not: null },
      },
      orderBy: { updatedAt: "desc" },
    });

    if (failedIntent?.providerRef && isOmiseIntent(failedIntent)) {
      let charge;
      try {
        charge = await retrieveOmiseCharge(failedIntent.providerRef);
      } catch (error) {
        logger.warn("Could not reconcile failed payment intent before creating another charge:", error);
        return res.status(409).json({
          error: {
            code: "PAYMENT_IN_PROGRESS",
            message: "An existing payment is still being reconciled",
            requestId: req.id,
          },
        });
      }

      if (charge.paid || charge.status === "successful") {
        const recoveredIntent = await fulfillPaymentIntent(
          failedIntent.paymentIntentId,
          charge.id,
        );
        return res.status(200).json({
          message: "Existing payment intent recovered",
          intent: serializePaymentIntent(recoveredIntent),
          checkout: buildCheckoutDetailsFromCharge(charge),
        });
      }

      if (!isTerminalChargeStatus(charge.status)) {
        return res.status(409).json({
          error: {
            code: "PAYMENT_IN_PROGRESS",
            message: "An existing payment is still in progress for this enrollment",
            requestId: req.id,
          },
        });
      }
    }

    let promptPayExpiresAt: Date | null = null;
    if (method === "promptpay") {
      promptPayExpiresAt = computePromptPayExpiresAt(
        enrollmentPackage ? null : enrollment.paymentExpiresAt,
      );
      if (!promptPayExpiresAt) {
        return res.status(400).json({
          error: {
            code: "ENROLLMENT_HOLD_EXPIRED",
            message: "Enrollment hold has expired. Please enroll again before paying.",
            requestId: req.id,
          },
        });
      }
    }

    // Chargeback protection: check the card BEFORE any money moves.
    let cardFingerprint: string | null = null;
    if (method === "card") {
      try {
        const token = await retrieveOmiseToken(omiseToken);
        cardFingerprint = token?.card?.fingerprint ?? null;
      } catch (tokenError) {
        // The fingerprint is still read from the charge afterwards.
        logger.warn("Could not read the card token before charging:", tokenError);
      }
      const refusal = await checkCardPaymentRisk({
        studentUserId: userId,
        tutorUserId,
        amountMinor: BigInt(amountSatang),
        cardFingerprint,
      });
      if (refusal) {
        return res.status(refusal.status).json({
          error: {
            code: refusal.code,
            message: refusal.message,
            requestId: req.id,
          },
        });
      }
    }

    const intent = await prisma.paymentIntent.create({
      data: {
        enrollmentId,
        enrollmentPackageId: enrollmentPackageId || undefined,
        studentUserId: userId,
        amountMinor: BigInt(amountSatang), // using BigInt as specified in schema
        currency: "THB",
        method,
        status: "PENDING",
        idempotencyKey: idempotencyKey || undefined,
      },
    });

    const chargeRefId = getChargeRefId(intent.paymentIntentId);
    let charge: OmiseCharge;
    try {
      charge = await createOmiseCharge({
        amount: amountSatang,
        currency: "THB",
        description: `Tutor Advantage enrollment ${enrollmentId}`,
        paymentIntentId: intent.paymentIntentId,
        enrollmentId,
        studentUserId: userId,
        returnUri: buildReturnUri(returnUri, intent.paymentIntentId),
        method,
        cardToken: omiseToken,
        ip: getClientIp(req),
        refId: chargeRefId,
        ...(method === "promptpay" && promptPayExpiresAt
          ? { expiresAt: promptPayExpiresAt }
          : {}),
      });
    } catch (chargeError) {
      // If the response was lost or timed out after Omise created the charge,
      // check Omise by ref_id before reporting an error.
      let recoveredCharge: OmiseCharge | null = null;
      try {
        recoveredCharge = await findOmiseChargeByRef(
          chargeRefId,
          intent.paymentIntentId,
          intent.createdAt,
        );
      } catch (lookupError) {
        logger.warn("Could not look up Omise charge after create error:", lookupError);
      }

      if (recoveredCharge) {
        charge = recoveredCharge;
      } else {
        // Definitive 4xx validation/token errors mean no charge was created on
        // Omise: mark only the intent FAILED (keep the enrollment hold alive so
        // the student can retry). For network/5xx/unknown errors, leave the
        // intent PENDING so a retry reconciles via findOmiseChargeByRef first.
        if (
          chargeError instanceof OmiseApiError &&
          chargeError.status >= 400 &&
          chargeError.status < 500 &&
          chargeError.code !== "duplicate_ref_id"
        ) {
          await prisma.paymentIntent.updateMany({
            where: {
              paymentIntentId: intent.paymentIntentId,
              status: "PENDING",
              providerRef: null,
            },
            data: { status: "FAILED" },
          });
        }
        throw chargeError;
      }
    }

    const finalIntent = await persistChargeOnIntent({
      intent,
      charge,
      cardFingerprint,
      tutorUserId,
    });

    // When returning, convert BigInt back to String/Number to keep JSON serializable
    return res.status(201).json({
      message: "Payment intent created successfully",
      intent: serializePaymentIntent(finalIntent),
      checkout: buildCheckoutDetailsFromCharge(charge),
    });
  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    if (error.code === "P2002") {
      return res.status(409).json({
        error: {
          code: "PAYMENT_IN_PROGRESS",
          message: "Another payment intent already exists for this enrollment",
          requestId: req.id,
        },
      });
    }
    logger.error("Create Payment Intent Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not create payment intent",
        details: error.message,
        requestId: req.id,
      },
    });
  }
}

export async function getPaymentConfig(_req: AuthenticatedRequest, res: Response) {
  return res.status(200).json({
    provider: "omise",
    publicKey: getOmisePublicKey(),
    configured: isOmiseConfigured(),
  });
}

export async function getPaymentStatus(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.user?.userId;
    const paymentIntentId = req.params.paymentIntentId;

    if (!userId) {
      return res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "User ID missing from token",
          requestId: req.id,
        },
      });
    }

    const intent = await prisma.paymentIntent.findUnique({
      where: { paymentIntentId },
    });

    if (!intent) {
      return res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "Payment intent not found",
          requestId: req.id,
        },
      });
    }

    if (intent.studentUserId !== userId) {
      return res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "Cannot view someone else's payment intent",
          requestId: req.id,
        },
      });
    }

    let currentIntent = intent;
    let checkout = await buildCheckoutDetails(intent);

    if (
      !intent.providerRef &&
      isOmiseIntent(intent) &&
      intent.status === "PENDING" &&
      isOmiseConfigured()
    ) {
      const recovered = await reconcilePendingIntentWithoutProviderRef(intent, null);
      if (recovered) {
        currentIntent = recovered.intent;
        checkout = recovered.checkout;
      }
    } else if (
      intent.providerRef &&
      isOmiseIntent(intent) &&
      ["PENDING", "FAILED"].includes(intent.status)
    ) {
      const charge = await retrieveOmiseCharge(intent.providerRef);
      checkout = buildCheckoutDetailsFromCharge(charge);

      if (charge.paid || charge.status === "successful") {
        currentIntent = await fulfillPaymentIntent(intent.paymentIntentId, charge.id);
      } else if (
        intent.status === "PENDING" &&
        ["failed", "expired", "reversed"].includes(charge.status)
      ) {
        currentIntent = await markPaymentIntentFailed(
          intent.paymentIntentId,
          charge.id,
        );
      }
    }

    return res.status(200).json({
      intent: serializePaymentIntent(currentIntent),
      checkout,
    });
  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Get Payment Status Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not fetch payment status",
        details: error.message,
        requestId: req.id,
      },
    });
  }
}

export async function getPromptPayQrCode(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userId = req.user?.userId;
    const paymentIntentId = req.params.paymentIntentId;

    if (!userId) {
      return res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "User ID missing from token",
          requestId: req.id,
        },
      });
    }

    const intent = await prisma.paymentIntent.findUnique({
      where: { paymentIntentId },
    });

    if (!intent) {
      return res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "Payment intent not found",
          requestId: req.id,
        },
      });
    }

    if (intent.studentUserId !== userId) {
      return res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "Cannot view someone else's QR code",
          requestId: req.id,
        },
      });
    }

    if (!intent.providerRef) {
      return res.status(400).json({
        error: {
          code: "QR_NOT_READY",
          message: "Payment intent has no Omise charge yet",
          requestId: req.id,
        },
      });
    }

    if (!isOmiseIntent(intent)) {
      return res.status(404).json({
        error: {
          code: "QR_NOT_FOUND",
          message: "This payment was not made with PromptPay and has no QR code",
          requestId: req.id,
        },
      });
    }

    const charge = await retrieveOmiseCharge(intent.providerRef);
    const downloadUri = charge.source?.scannable_code?.image?.download_uri;

    if (!downloadUri) {
      return res.status(404).json({
        error: {
          code: "QR_NOT_FOUND",
          message: "Omise did not return a PromptPay QR code for this charge",
          requestId: req.id,
        },
      });
    }

    const dataUri = await downloadOmiseDocumentAsDataUri(downloadUri);

    return res.status(200).json({
      paymentIntentId,
      chargeId: charge.id,
      dataUri,
    });
  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Get PromptPay QR Code Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not fetch PromptPay QR code",
        details: error.message,
        requestId: req.id,
      },
    });
  }
}

export async function fulfillPaymentIntent(paymentIntentId: string, providerRef?: string | null) {
  return prisma.$transaction((tx) => fulfillPaymentIntentTx(tx, paymentIntentId, providerRef));
}

/**
 * fulfillPaymentIntent() on a caller's transaction, so activation can commit
 * or roll back together with other writes (discount code redemption). The
 * returned intent is not SUCCESS when the payment was already settled or when
 * another paid intent exists for the same target (this one is flagged
 * DUPLICATE_REFUND_REQUIRED and logged as an unresolved finance exception so
 * staff can issue a refund).
 */
export async function fulfillPaymentIntentTx(
  tx: Prisma.TransactionClient,
  paymentIntentId: string,
  providerRef?: string | null,
) {
  const existingIntent = await tx.paymentIntent.findUnique({
    where: { paymentIntentId },
  });

  if (!existingIntent) {
    throw new Error("PAYMENT_INTENT_NOT_FOUND");
  }

  if (existingIntent.status === "SUCCESS") {
    return existingIntent;
  }

  // A refunded / charged-back / disputed / duplicate-refund payment must never
  // be re-activated by a late "paid" notification for the same charge.
  if (SETTLED_NEGATIVE_STATUSES.includes(existingIntent.status)) {
    return existingIntent;
  }

  const fulfillmentEnrollment = await tx.enrollment.findUnique({
    where: { enrollmentId: existingIntent.enrollmentId },
    select: {
      status: true,
      classId: true,
      class: { select: { tutorUserId: true } },
    },
  });

  let duplicateSuccess = await tx.paymentIntent.findFirst({
    where: {
      enrollmentId: existingIntent.enrollmentId,
      enrollmentPackageId: existingIntent.enrollmentPackageId,
      studentUserId: existingIntent.studentUserId,
      status: { in: PAID_INTENT_STATUSES },
      NOT: { paymentIntentId },
    },
  });

  // Also catch a second paid enrollment for the same student and class
  // (e.g., an expired hold's PromptPay QR paid after re-enrolling and paying).
  if (
    !duplicateSuccess &&
    !existingIntent.enrollmentPackageId &&
    fulfillmentEnrollment?.classId &&
    typeof tx.enrollment?.findMany === "function"
  ) {
    const siblingEnrollments = await tx.enrollment.findMany({
      where: {
        classId: fulfillmentEnrollment.classId,
        studentUserId: existingIntent.studentUserId,
        NOT: { enrollmentId: existingIntent.enrollmentId },
      },
      select: { enrollmentId: true },
    });
    const siblingIds = Array.isArray(siblingEnrollments)
      ? siblingEnrollments.map((item) => item.enrollmentId)
      : [];
    if (siblingIds.length > 0) {
      duplicateSuccess = await tx.paymentIntent.findFirst({
        where: {
          enrollmentId: { in: siblingIds },
          enrollmentPackageId: null,
          studentUserId: existingIntent.studentUserId,
          status: { in: PAID_INTENT_STATUSES },
          NOT: { paymentIntentId },
        },
      });
    }
  }

  if (duplicateSuccess) {
    const paidAt = existingIntent.paidAt ?? new Date();
    const flaggedIntent = await tx.paymentIntent.update({
      where: { paymentIntentId },
      data: {
        status: "DUPLICATE_REFUND_REQUIRED",
        providerRef: providerRef ?? existingIntent.providerRef,
        paidAt,
      },
    });

    const student =
      typeof tx.user?.findUnique === "function"
        ? await tx.user.findUnique({
            where: { userId: existingIntent.studentUserId },
            select: { displayName: true, email: true },
          })
        : null;

    if (typeof tx.exception?.create === "function") {
      await tx.exception.create({
        data: {
          type: "DUPLICATE_PAYMENT_REFUND_REQUIRED",
          studentUserId: existingIntent.studentUserId,
          studentName: student?.displayName ?? student?.email ?? null,
          classId: fulfillmentEnrollment?.classId ?? null,
          provider: `OMISE / ${existingIntent.method.toUpperCase()}`,
          amountMinor: existingIntent.amountMinor,
          status: "UNRESOLVED",
          errorDetail: `Duplicate successful payment ${paymentIntentId} (charge ${providerRef ?? existingIntent.providerRef ?? "unknown"}) captured after paid intent ${duplicateSuccess.paymentIntentId} (enrollment ${duplicateSuccess.enrollmentId}). Refund required.`,
        },
      });
    }

    logger.warn(
      `[Payment] Flagged duplicate successful payment ${paymentIntentId} for refund (duplicate of ${duplicateSuccess.paymentIntentId})`,
    );

    return flaggedIntent;
  }

  const earningTutorUserId = fulfillmentEnrollment?.class?.tutorUserId;
  const cancelledEnrollment = !existingIntent.enrollmentPackageId
    ? fulfillmentEnrollment
    : null;

  const intent = await tx.paymentIntent.update({
    where: { paymentIntentId },
    data: {
      status: "SUCCESS",
      providerRef,
      paidAt: new Date(),
      ...(earningTutorUserId ? { earningTutorUserId } : {}),
    },
  });

  if (intent.enrollmentPackageId) {
    await tx.enrollmentPackage.update({
      where: { enrollmentPackageId: intent.enrollmentPackageId },
      data: {
        status: "ACTIVE",
        paymentTransactionId: providerRef,
      },
    });
  } else {
    await tx.enrollment.update({
      where: { enrollmentId: intent.enrollmentId },
      data: {
        status: "ACTIVE",
        paymentTransactionId: providerRef,
      },
    });

    if (cancelledEnrollment?.status === "CANCELLED") {
      await tx.class.update({
        where: { classId: cancelledEnrollment.classId },
        data: { enrolledCount: { increment: 1 } },
      });
    }

    await tx.enrollmentPackage.updateMany({
      where: {
        enrollmentId: intent.enrollmentId,
        classBookCycle: { classId: fulfillmentEnrollment?.classId, sequence: 1 },
        status: { in: ["PENDING_PAYMENT", "CANCELLED"] },
      },
      data: {
        status: "ACTIVE",
        paymentTransactionId: providerRef,
      },
    });
  }

  await tx.paymentReceipt.upsert({
    where: { paymentIntentId },
    update: {},
    create: {
      paymentIntentId,
      studentUserId: intent.studentUserId,
      receiptNumber: buildReceiptNumber(paymentIntentId),
      grossAmountMinor: intent.amountMinor,
      vatAmountMinor: 0n,
      netAmountMinor: intent.amountMinor,
      currency: intent.currency,
    },
  });

  return intent;
}

export async function confirmMockPayment(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    if (process.env.NODE_ENV === "production") {
      return res.status(403).json({
        error: {
          code: "MOCK_PAYMENT_DISABLED",
          message: "Mock payment confirmation is disabled in production",
          requestId: req.id,
        },
      });
    }

    const userId = req.user?.userId;
    const { paymentIntentId } = req.body;

    if (!userId) {
      return res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "User ID missing from token",
          requestId: req.id,
        },
      });
    }

    if (!paymentIntentId) {
      return res.status(400).json({
        error: {
          code: "BAD_REQUEST",
          message: "paymentIntentId is required",
          requestId: req.id,
        },
      });
    }

    const intent = await prisma.paymentIntent.findUnique({
      where: { paymentIntentId },
    });

    if (!intent) {
      return res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "Payment intent not found",
          requestId: req.id,
        },
      });
    }

    if (intent.studentUserId !== userId) {
      return res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "Cannot confirm someone else's payment intent",
          requestId: req.id,
        },
      });
    }

    const providerRef = `mock_${paymentIntentId}`;

    await prisma.paymentEvent.create({
      data: {
        paymentIntentId,
        eventType: "mock.charge.successful",
        rawPayload: {
          id: providerRef,
          status: "successful",
          metadata: { paymentIntentId },
        },
        occurredAt: new Date(),
      },
    });

    const fulfilledIntent = await fulfillPaymentIntent(paymentIntentId, providerRef);

    return res.status(200).json({
      message: "Mock payment confirmed",
      intent: {
        ...fulfilledIntent,
        amountMinor: Number(fulfilledIntent.amountMinor),
      },
    });
  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Confirm Mock Payment Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not confirm mock payment",
        details: error.message,
        requestId: req.id,
      },
    });
  }
}

export async function handleWebhook(req: Request, res: Response) {
  try {
    const payload = req.body as any;

    if (!verifyWebhookSignature(req, payload)) {
      return res.status(401).send("Invalid webhook signature");
    }

    const eventType = payload.key || payload.type || "charge.complete";
    const providerRef = payload.data?.id || payload.id;
    const providerEventId = getWebhookEventId(payload, providerRef);
    const paymentIntentId = payload.data?.metadata?.paymentIntentId;
    const payloadStatus = payload.data?.status || payload.status;
    const isSuccessful =
      payload.data?.status === "successful" ||
      payload.status === "successful" ||
      payload.data?.paid === true ||
      payload.paid === true;
    const isNegativeOutcome = ["failed", "expired", "reversed"].includes(payloadStatus);

    if (providerEventId) {
      const existingEvent = await prisma.paymentEvent.findUnique({
        where: { providerEventId },
      });
      if (existingEvent) {
        return res.status(200).send("Webhook replay ignored");
      }
    }

    // Chargebacks (Omise "dispute.*") and refunds ("refund.*") carry a dispute
    // / refund object that only points at our charge (data.charge).
    const classified = classifyOmiseEvent(payload);
    if (classified.kind !== "charge") {
      const result = await handleDisputeOrRefundEvent(classified);
      await prisma.paymentEvent.create({
        data: {
          paymentIntentId: result.paymentIntentId,
          providerEventId: providerEventId || null,
          eventType,
          rawPayload: payload,
          occurredAt: new Date(),
        },
      });
      return res.status(200).send(`Webhook processed: ${result.outcome}`);
    }

    if (!paymentIntentId) {
      // If we don't know what intent this belongs to, just ack it to prevent retries
      await prisma.paymentEvent.create({
        data: {
          paymentIntentId: null,
          providerEventId: providerEventId || null,
          eventType,
          rawPayload: payload,
          occurredAt: new Date(),
        },
      });
      return res.status(200).send("Event recorded without intent mapping");
    }

    // Omise webhook payloads are notifications, not the source of truth. Any
    // event that can change payment state must be tied to the stored intent and
    // confirmed by retrieving the charge from Omise.
    const requiresChargeVerification = isSuccessful || isNegativeOutcome;
    const verifiedCharge =
      requiresChargeVerification && providerRef
        ? await retrieveAndVerifyOmiseCharge(paymentIntentId, providerRef)
        : null;

    if (verifiedCharge && (verifiedCharge.paid || verifiedCharge.status === "successful")) {
      await fulfillPaymentIntent(paymentIntentId, verifiedCharge.id);
      // A charge update can also report a refund made in the Omise dashboard.
      if (Number(verifiedCharge.refunded_amount ?? 0) > 0) {
        const current = await prisma.paymentIntent.findUnique({ where: { paymentIntentId } });
        if (current) {
          await applyRefundedCharge(
            current,
            verifiedCharge,
            `charge-refunded:${verifiedCharge.refunded_amount}`,
          );
        }
      }
    } else if (
      isNegativeOutcome &&
      verifiedCharge &&
      isTerminalChargeStatus(verifiedCharge.status)
    ) {
      // A terminal failure event is not a refund. In particular, do not let a
      // stale failure notification claw back an already-successful payment.
      await markPaymentIntentFailed(paymentIntentId, verifiedCharge.id);
    }

    // Record the event after state reconciliation so a failed processing
    // attempt can be retried safely by the provider.
    await prisma.paymentEvent.create({
      data: {
        paymentIntentId,
        providerEventId: providerEventId || null,
        eventType,
        rawPayload: payload,
        occurredAt: new Date(),
      },
    });

    return res.status(200).send("Webhook processed successfully");
  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Payment Webhook Error:", error);
    // Return 200 even on errors for certain webhook providers to stop blast retries,
    // unless we strictly want them to retry. Returning 500 for now for visibility.
    return res.status(500).send("Webhook processing failed");
  }
}

export async function markPaymentIntentFailed(
  paymentIntentId: string,
  providerRef: string | null | undefined,
) {
  const intent = await prisma.paymentIntent.findUnique({
    where: { paymentIntentId },
  });

  if (!intent) throw new Error("PAYMENT_INTENT_NOT_FOUND");

  // A late failure notification must never move a paid intent backwards.
  if (
    intent.status === "SUCCESS" ||
    SETTLED_NEGATIVE_STATUSES.includes(intent.status)
  ) {
    return intent;
  }

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.paymentIntent.updateMany({
      where: {
        paymentIntentId,
        status: { notIn: ["SUCCESS", ...SETTLED_NEGATIVE_STATUSES] },
      },
      data: { status: "FAILED", providerRef },
    });

    if (claimed.count !== 1) {
      return (await tx.paymentIntent.findUnique({
        where: { paymentIntentId },
      })) ?? intent;
    }

    const failedIntent = await tx.paymentIntent.findUnique({
      where: { paymentIntentId },
    });
    if (!failedIntent) throw new Error("PAYMENT_INTENT_NOT_FOUND");

    if (intent.enrollmentPackageId) {
      await tx.enrollmentPackage.updateMany({
        where: {
          enrollmentPackageId: intent.enrollmentPackageId,
          status: "PENDING_PAYMENT",
        },
        data: {
          status: "CANCELLED",
        },
      });

      return failedIntent;
    }

    const cancelled = await tx.enrollment.updateMany({
      where: {
        enrollmentId: intent.enrollmentId,
        status: "PENDING_PAYMENT",
      },
      data: {
        status: "CANCELLED",
        paymentExpiresAt: null,
      },
    });

    if (cancelled.count > 0) {
      const enrollment = await tx.enrollment.findUnique({
        where: { enrollmentId: intent.enrollmentId },
        select: { classId: true, class: { select: { enrolledCount: true } } },
      });

      if (enrollment) {
        await tx.class.update({
          where: { classId: enrollment.classId },
          data: {
            enrolledCount: Math.max(0, enrollment.class.enrolledCount - 1),
          },
        });
      }
    }

    return failedIntent;
  });
}

function verifyWebhookSignature(req: Request, payload: unknown) {
  const secret = process.env.OMISE_WEBHOOK_SECRET;
  if (!secret && areDevRoutesEnabled()) {
    return true;
  }

  if (!secret) {
    logger.error("CRITICAL: Webhook secret is not configured");
    return false;
  }

  const signature = req.headers["omise-signature"] || req.headers["x-omise-signature"];
  const timestamp = req.headers["omise-signature-timestamp"];
  if (!signature || Array.isArray(signature) || !timestamp || Array.isArray(timestamp)) {
    return false;
  }

  const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(payload);
  const expected = crypto
    .createHmac("sha256", Buffer.from(secret, "base64"))
    .update(`${timestamp}.${rawBody}`)
    .digest();

  return signature.split(",").some((candidate) => {
    const normalizedSignature = candidate.trim().replace(/^sha256=/, "");
    const signatureBuffer = Buffer.from(normalizedSignature, "hex");
    return (
      signatureBuffer.length === expected.length &&
      crypto.timingSafeEqual(signatureBuffer, expected)
    );
  });
}

function getWebhookEventId(payload: unknown, providerRef: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }

  const candidate = payload as {
    event_id?: unknown;
    id?: unknown;
  };
  if (typeof candidate.event_id === "string" && candidate.event_id.trim()) {
    return candidate.event_id.trim();
  }

  // Omise event payloads normally put the event id at the top level and the
  // charge id under data.id. If a simplified/provider-compatible payload has
  // only the charge id, do not use it as the event id: every status update for
  // that charge must remain processable.
  if (
    typeof candidate.id === "string" &&
    candidate.id.trim() &&
    candidate.id !== providerRef
  ) {
    return candidate.id.trim();
  }

  // Some webhook-compatible gateways omit an event id. A payload fingerprint
  // gives retries of the same notification idempotent handling while keeping
  // pending, failed, and successful notifications for one charge distinct.
  const serialized = JSON.stringify(payload);
  return `synthetic:${crypto
    .createHash("sha256")
    .update(serialized ?? "")
    .digest("hex")}`;
}

export function serializePaymentIntent(intent: {
  paymentIntentId: string;
  enrollmentId: string;
  enrollmentPackageId?: string | null;
  studentUserId: string;
  amountMinor: bigint;
  refundedAmountMinor?: bigint | null;
  currency: string;
  method: string;
  status: string;
  idempotencyKey: string | null;
  providerRef: string | null;
  paidAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...intent,
    amountMinor: Number(intent.amountMinor),
    refundedAmountMinor: Number(intent.refundedAmountMinor ?? 0n),
  };
}

function isTerminalChargeStatus(status: string) {
  return ["failed", "expired", "reversed"].includes(status);
}

async function buildCheckoutDetails(intent: { method: string; providerRef: string | null }) {
  // Only an Omise charge has checkout details (a discount code payment has none).
  if (!intent.providerRef || !isOmiseIntent(intent)) return null;

  try {
    const charge = await retrieveOmiseCharge(intent.providerRef);
    return buildCheckoutDetailsFromCharge(charge);
  } catch (error) {
    logger.error("Could not retrieve Omise checkout details:", error);
    return { providerRef: intent.providerRef };
  }
}

function buildCheckoutDetailsFromCharge(charge: {
  id: string;
  status: string;
  paid?: boolean;
  authorize_uri?: string | null;
  failure_code?: string | null;
  failure_message?: string | null;
  source?: {
    scannable_code?: {
      image?: {
        download_uri?: string;
      };
    };
  } | null;
}) {
  return {
    provider: "omise",
    chargeId: charge.id,
    status: charge.status,
    paid: Boolean(charge.paid),
    authorizeUri: charge.authorize_uri || null,
    qrCodeUrl: charge.source?.scannable_code?.image?.download_uri || null,
    failureCode: charge.failure_code || null,
    failureMessage: charge.failure_message || null,
  };
}

function buildReturnUri(returnUri: unknown, paymentIntentId: string) {
  const defaultStudentAppBaseUrl = process.env.NODE_ENV === "production"
    ? "https://student-liff-1090865515742.asia-southeast1.run.app"
    : "https://resource-pushpin-tabby.ngrok-free.dev";
  const fallbackBase =
    process.env.STUDENT_APP_BASE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    defaultStudentAppBaseUrl;
  const fallback = `${fallbackBase.replace(/\/$/, "")}/payment`;
  const candidate = typeof returnUri === "string" && returnUri ? returnUri : fallback;

  try {
    const url = new URL(candidate);
    url.searchParams.set("paymentIntentId", paymentIntentId);
    url.searchParams.set("paymentReturn", "omise");
    return url.toString();
  } catch {
    return `${fallback}?paymentIntentId=${encodeURIComponent(paymentIntentId)}&paymentReturn=omise`;
  }
}

function getClientIp(req: Request) {
  const forwardedFor = req.headers["x-forwarded-for"];
  if (typeof forwardedFor === "string") {
    return forwardedFor.split(",")[0]?.trim();
  }
  return req.ip;
}

/**
 * Age / guardian checks every payment needs. Pass `client` (a transaction)
 * when calling from inside an interactive transaction, so the check does not
 * wait for a second pool connection while the transaction holds one.
 */
export async function getPaymentGuardianGate(
  userId: string,
  client: Pick<Prisma.TransactionClient, "user" | "userConsent"> = prisma,
) {
  const student = await client.user.findUnique({
    where: { userId },
    select: { dateOfBirth: true },
  });
  if (!student?.dateOfBirth) {
    return {
      status: 400,
      code: "DATE_OF_BIRTH_REQUIRED",
      message: "Date of birth is required before payment",
    } as const;
  }
  if (!isUnderGuardianAge(student.dateOfBirth)) return null;

  const guardianConsent = await client.userConsent.findFirst({
    where: {
      userId,
      consentType: GUARDIAN_CONSENT_TYPE,
      status: CONSENT_STATUS_GRANTED,
    },
  });
  if (guardianConsent) return null;

  return {
    status: 403,
    code: "GUARDIAN_CONSENT_REQUIRED",
    message: "Guardian consent is required before payment",
  } as const;
}

export async function getPaymentHistory(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "User ID missing from token",
          requestId: req.id,
        },
      });
    }

    // 1. Fetch payments
    const payments = await prisma.paymentIntent.findMany({
      where: { studentUserId: userId },
      orderBy: { createdAt: "desc" },
      include: { receipt: true },
    });

    if (payments.length === 0) {
      return res.status(200).json({ payments: [] });
    }

    // 2. Collect unique enrollment IDs
    const enrollmentIds = [...new Set(payments.map(p => p.enrollmentId))];

    // 3. Fetch related Enrollments and their Class/Book info
    const enrollments = await prisma.enrollment.findMany({
      where: { enrollmentId: { in: enrollmentIds } },
      include: {
        class: {
          include: {
            book: true,
          },
        },
      },
    });

    // Map enrollments by ID for fast lookup
    const enrollmentMap = enrollments.reduce((acc: any, curr) => {
      acc[curr.enrollmentId] = curr;
      return acc;
    }, {});

    // 4. Combine data and format BigInts
    const result = payments.map(payment => {
      const enrollment = enrollmentMap[payment.enrollmentId];
      
      return {
        paymentIntentId: payment.paymentIntentId,
        amountMinor: Number(payment.amountMinor),
        currency: payment.currency,
        method: payment.method,
        status: payment.status,
        providerRef: payment.providerRef,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
        updatedAt: payment.updatedAt,
        receipt: payment.receipt
          ? {
              receiptNumber: payment.receipt.receiptNumber,
              grossAmountMinor: Number(payment.receipt.grossAmountMinor),
              vatAmountMinor: Number(payment.receipt.vatAmountMinor),
              netAmountMinor: Number(payment.receipt.netAmountMinor),
              status: payment.receipt.status,
              issuedAt: payment.receipt.issuedAt,
            }
          : null,
        enrollment: enrollment ? {
          enrollmentId: enrollment.enrollmentId,
          status: enrollment.status,
          class: {
            classId: enrollment.class.classId,
            title: enrollment.class.title,
            book: {
              title: enrollment.class.book.title,
              bookCode: enrollment.class.book.bookCode,
            }
          }
        } : null
      };
    });

    return res.status(200).json({
      payments: result,
    });

  } catch (error_err) {
    const error = error_err as Error & { code?: string; details?: string; };
    logger.error("Get Payment History Error:", error);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not fetch payment history",
        details: error.message,
        requestId: req.id,
      },
    });
  }
}

