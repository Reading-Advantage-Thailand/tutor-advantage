import { describe, expect, it } from "vitest";
import { getLoginError, identityCallbackErrorCode } from "./login-error";

describe("getLoginError", () => {
  it("shows nothing without an error code", () => {
    expect(getLoginError(undefined)).toBeNull();
    expect(getLoginError("")).toBeNull();
  });

  it("explains a Google account that is not registered as a tutor", () => {
    expect(getLoginError("not_tutor")).toEqual({
      tone: "warning",
      message: "บัญชีนี้ยังไม่ได้ลงทะเบียนเป็นครู กรุณาเข้าสู่ระบบด้วยอีเมลที่แจ้งกับทีมงาน หรือติดต่อแอดมิน",
    });
  });

  it("maps the OAuth callback errors that used to be silent", () => {
    expect(getLoginError("invalid_state")?.message).toBe("การเข้าสู่ระบบหมดเวลา กรุณากดเข้าสู่ระบบด้วย Google อีกครั้ง");
    expect(getLoginError("missing_code")?.message).toBe("เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    expect(getLoginError("server_error")).toEqual({ tone: "danger", message: "ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง" });
    expect(getLoginError("account_suspended")?.tone).toBe("danger");
  });

  it("explains an unverified Google email that cannot claim an account", () => {
    expect(getLoginError("email_not_verified")).toEqual({
      tone: "warning",
      message: "อีเมลของบัญชี Google นี้ยังไม่ได้ยืนยัน กรุณายืนยันอีเมลกับ Google ก่อน หรือติดต่อแอดมิน",
    });
  });

  it("explains a staff or non-tutor role that cannot sign in to the tutor portal", () => {
    expect(getLoginError("role_not_allowed")).toEqual({
      tone: "warning",
      title: "ไม่สามารถใช้อีเมลนี้เข้าสู่ระบบพอร์ทัลครูได้",
      message:
        "บัญชี Google นี้ลงทะเบียนไว้ในบทบาทแอดมิน ฝ่ายการเงิน หรือบทบาทอื่นที่ไม่ใช่ครูผู้สอน ระบบจึงแยกสิทธิ์ออกจากพอร์ทัลครูเพื่อความปลอดภัย กรุณาเข้าสู่ระบบด้วยบัญชี Google อื่นสำหรับครูผู้สอน หรือติดต่อแอดมิน",
    });
  });

  it("picks the callback error code from the identity-service rejection", () => {
    expect(identityCallbackErrorCode({ error: { details: "ACCOUNT_SUSPENDED" } })).toBe("account_suspended");
    expect(
      identityCallbackErrorCode({ error: { code: "UNAUTHORIZED", details: "EMAIL_NOT_VERIFIED" } }),
    ).toBe("email_not_verified");
    expect(
      identityCallbackErrorCode({ error: { code: "UNAUTHORIZED", details: "ROLE_TRANSITION_NOT_ALLOWED" } }),
    ).toBe("role_not_allowed");
    expect(
      identityCallbackErrorCode({ error: { code: "UNAUTHORIZED", details: "STAFF_ACCOUNT_LINK_FORBIDDEN" } }),
    ).toBe("role_not_allowed");
    expect(identityCallbackErrorCode({ error: { code: "UNAUTHORIZED", details: "invalid_grant" } })).toBe(
      "identity_service_error",
    );
    expect(identityCallbackErrorCode({})).toBe("identity_service_error");
    expect(identityCallbackErrorCode(null)).toBe("identity_service_error");
  });

  it("falls back to a generic message for other codes", () => {
    expect(getLoginError("identity_service_error")?.message).toBe("เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่ หรือติดต่อแอดมิน");
    expect(getLoginError(["something_else", "not_tutor"])?.message).toBe("เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่ หรือติดต่อแอดมิน");
  });
});
