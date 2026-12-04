import { NextRequest, NextResponse } from "next/server";
import { readBoundedText } from "@tutor-advantage/shared-config/dist/boundedBody";

export async function POST(req: NextRequest) {
  const text = await readBoundedText(req, 16 * 1024);
  if (typeof text !== "string") return new Response(null, { status: text });
  try {
    const report = (JSON.parse(text))?.["csp-report"];
    const directive = report?.["effective-directive"];
    const blocked = report?.["blocked-uri"];
    const target = typeof blocked === "string" ? URL.parse(blocked) : null;
    console.error("[CSP-VIOLATION]", {
      directive: typeof directive === "string" && /^[a-z-]{1,50}$/.test(directive) ? directive : "unknown",
      blockedOrigin: target?.protocol === "https:" || target?.protocol === "http:" ? target.origin : "inline-or-local",
    });
  } catch {
    console.error("[CSP-VIOLATION] unparseable body");
  }
  return NextResponse.json({ ok: true });
}
