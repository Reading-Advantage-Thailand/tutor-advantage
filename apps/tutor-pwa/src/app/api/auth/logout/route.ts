import { NextRequest, NextResponse } from "next/server";
import { storytimeMarker, tutorSignout } from "@tutor-advantage/shared-config/dist/storytimeSignout";
import { LEARNING_URL } from "@/lib/service-urls";

export async function POST(request: NextRequest) {
  const marker = storytimeMarker("tutor");
  const result = await tutorSignout(request, request.cookies.get("tutor_session")?.value,
    request.cookies.has(marker), LEARNING_URL, "tutor");
  if (result.status === 403) return result;
  const response = new NextResponse(result.body, { status: result.status, headers: result.headers });
  response.cookies.set(marker, "", { path: "/api", maxAge: 0 });

  response.cookies.set("tutor_session", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}
