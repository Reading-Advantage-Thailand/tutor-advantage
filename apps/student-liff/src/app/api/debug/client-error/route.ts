import { NextRequest, NextResponse } from "next/server";
import { readBoundedText } from "@tutor-advantage/shared-config/dist/boundedBody";
import { clientDiagnostic } from "../../../../lib/clientDiagnostic";

export async function POST(req: NextRequest) {
  const text = await readBoundedText(req, 16 * 1024);
  if (typeof text !== "string") return new Response(null, { status: text });
  try {
    const record = clientDiagnostic(JSON.parse(text));
    if (record.level === "error") {
      console.error("[CLIENT-ERROR]", record);
    } else {
      console.info("[CLIENT-BREADCRUMB]", record);
    }
  } catch {
    console.error("[CLIENT-ERROR] unparseable body");
  }
  return NextResponse.json({ ok: true });
}
