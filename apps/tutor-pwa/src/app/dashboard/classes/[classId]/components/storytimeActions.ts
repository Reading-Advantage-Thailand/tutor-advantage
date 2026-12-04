"use server";

import { cookies } from "next/headers";
import { LEARNING_URL } from "@/lib/service-urls";
import type { StorytimeOutline } from "@tutor-advantage/shared-config/dist/storytimeView";
import { trustedStorytimeUrl } from "@tutor-advantage/shared-config/dist/storytimeOrigins";

async function request(cycleId: string, suffix: string, method: "GET" | "PUT") {
  const token = (await cookies()).get("tutor_session")?.value;
  if (!token) throw new Error("กรุณาเข้าสู่ระบบ");
  const service = trustedStorytimeUrl(LEARNING_URL, false);
  if (!service || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cycleId)) throw new Error("เปิดข้อมูลคลาส Storytime ไม่สำเร็จ");
  const response = await fetch(service.href.replace(/\/$/, "") + "/v1/book-cycles/" + cycleId + "/storytime" + suffix, {
    headers: { Authorization: "Bearer " + token }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000), method,
  });
  if (!response.ok) throw new Error("เปิดข้อมูลคลาส Storytime ไม่สำเร็จ");
  return response.json();
}

export async function getStorytimeOutline(cycleId: string): Promise<StorytimeOutline> {
  return request(cycleId, "", "GET");
}

export async function markStorytimeDayTaught(cycleId: string, week: number, day: number) {
  await request(cycleId, "/weeks/" + Number(week) + "/days/" + Number(day) + "/taught", "PUT");
}
