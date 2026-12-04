import { cookies } from "next/headers";
import { storytimeHandoff } from "@tutor-advantage/shared-config/dist/storytimeHandoff";
import { LEARNING_URL } from "@/lib/service-urls";

export async function POST(request: Request) {
  return storytimeHandoff(request, (await cookies()).get("student-session")?.value, LEARNING_URL, "student");
}
