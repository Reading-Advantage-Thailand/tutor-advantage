"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { IDENTITY_URL } from "@/lib/service-urls";

export interface SubmitTutorApplicationPayload {
  fullName: string;
  phoneNumber: string;
  lineId?: string;
  teachingExperience: string;
  qualifications?: string;
}

export type SubmitTutorApplicationResult =
  | { ok: true; tutorApprovalStatus: string }
  | { ok: false; code: string; message?: string };

export async function submitTutorApplicationAction(
  payload: SubmitTutorApplicationPayload,
): Promise<SubmitTutorApplicationResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get("tutor_session")?.value;
  if (!token) {
    return { ok: false, code: "UNAUTHORIZED" };
  }

  try {
    const res = await fetch(`${IDENTITY_URL}/v1/users/me/tutor-application`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fullName: payload.fullName.trim(),
        phoneNumber: payload.phoneNumber.trim(),
        lineId: payload.lineId?.trim() || undefined,
        teachingExperience: payload.teachingExperience.trim(),
        qualifications: payload.qualifications?.trim() || undefined,
      }),
      cache: "no-store",
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        code: data?.error?.code || "SUBMIT_FAILED",
        message: data?.error?.message,
      };
    }

    revalidatePath("/dashboard", "layout");
    return {
      ok: true,
      tutorApprovalStatus: String(data?.tutorApprovalStatus || "PENDING"),
    };
  } catch (error) {
    console.error("[submitTutorApplicationAction] failed:", error);
    return { ok: false, code: "SUBMIT_FAILED" };
  }
}
