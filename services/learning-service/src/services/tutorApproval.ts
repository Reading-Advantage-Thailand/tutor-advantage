import { isTutorApproved } from "@tutor-advantage/shared-config";
import { prisma } from "@tutor-advantage/database";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";

export const TUTOR_APPROVAL_REQUIRED_CODE = "TUTOR_APPROVAL_REQUIRED";
export const TUTOR_NOT_APPROVED_CODE = "TUTOR_NOT_APPROVED";

export async function checkTutorApproved(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { userId },
    select: { role: true, isActive: true, tutorApprovalStatus: true },
  });
  return isTutorApproved(user);
}

export function tutorApprovalRequiredResponse(req: AuthenticatedRequest) {
  return {
    error: {
      code: TUTOR_APPROVAL_REQUIRED_CODE,
      message: "บัญชีผู้สอนต้องได้รับการอนุมัติจากทีมงานก่อนสร้างคลาสหรือเริ่มสอน",
      requestId: req.id,
    },
  };
}
