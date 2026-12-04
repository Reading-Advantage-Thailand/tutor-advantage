import { randomBytes } from "node:crypto";
import { isSameOriginPost, trustedStorytimeUrl } from "./storytimeOrigins";

export type StorytimeAppRole = "student" | "tutor";

// Lets a client that opened the reader still revoke its grants if the pilot is later disabled.
export function storytimeMarker(role: StorytimeAppRole) {
  return "storytime-opened-" + role;
}

export async function revokeStorytimeSession(token: string, learningUrl: string) {
  const learning = trustedStorytimeUrl(learningUrl, false);
  if (!learning) return false;
  try {
    const reply = await fetch(learning.href.replace(/\/$/, "") + "/v1/storytime/logout", {
      method: "POST", headers: { Authorization: "Bearer " + token }, cache: "no-store",
      redirect: "error", signal: AbortSignal.timeout(5000),
    });
    return reply.status === 204 || reply.status === 401;
  } catch { return false; }
}

/** A tutor changing accounts can finish signing out on this origin before trying again. */
export function retryTutorSignoutPage() {
  const nonce = randomBytes(16).toString("base64");
  return new Response(`<!doctype html><html lang="th"><meta charset="utf-8"><title>ออกจากบัญชีเดิม</title><form method="post" action="/api/auth/logout?browser=1"><button>ออกจากบัญชีเดิม</button></form><script nonce="${nonce}">document.forms[0].submit()</script></html>`, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Referrer-Policy": "strict-origin",
      "Content-Security-Policy": `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'nonce-${nonce}'` },
  });
}

/** The cookie route clears its own credentials even if the private learning service is down. */
export async function tutorSignout(
  request: Request, token: string | undefined, openedStorytime: boolean, learningUrl: string, role: StorytimeAppRole,
) {
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "strict-origin", "X-Content-Type-Options": "nosniff" });
  if (!isSameOriginPost(request)) return new Response(null, { status: 403, headers });

  const storyOrigin = trustedStorytimeUrl(process.env.STORYTIME_APP_ORIGIN ?? "", true)?.origin;
  const query = new URL(request.url).searchParams;
  const closeReader = openedStorytime || (query.get("browser") === "1" && query.get("reader") === "1");
  let confirmed = !closeReader;
  if (token && (process.env.STORYTIME_APP_ORIGIN || openedStorytime)) {
    confirmed = await revokeStorytimeSession(token, learningUrl);
  }
  if (query.get("browser") !== "1") {
    return Response.json({ success: true, ...(!confirmed && { storytimeSignoutUnconfirmed: true }) }, { headers });
  }
  const login = role === "student" ? "/login" : "/";
  if (confirmed && (!closeReader || !storyOrigin)) {
    headers.set("Location", login);
    return new Response(null, { status: 303, headers });
  }

  const nonce = randomBytes(16).toString("base64");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Content-Security-Policy", `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' ${storyOrigin ?? ""}; script-src 'nonce-${nonce}'`);
  const action = storyOrigin ? `<form method="post" action="${storyOrigin}/api/tutor/logout"><button>ออกจาก Storytime บนเครื่องนี้</button></form><script nonce="${nonce}">document.forms[0].submit()</script>`
    : "<p>กรุณาปิดหน้าต่าง Storytime และล้างข้อมูลเว็บไซต์ Storytime ก่อนให้คนอื่นใช้เครื่องนี้</p>";
  const detail = confirmed ? "กำลังออกจาก Storytime บนเครื่องนี้" : "ยังยืนยันการสิ้นสุดเซสชัน Storytime กับเซิร์ฟเวอร์ไม่ได้";
  return new Response(`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ออกจาก Tutor แล้ว</title><main><h1>ออกจาก Tutor แล้ว</h1><p>${detail}</p>${action}<p><a href="${login}">กลับหน้าเข้าสู่ระบบ</a></p></main></html>`, { headers });
}
