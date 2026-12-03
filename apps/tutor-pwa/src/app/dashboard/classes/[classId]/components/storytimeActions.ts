"use server";

import { cookies } from "next/headers";
import { LEARNING_URL } from "@/lib/service-urls";
import type { StorytimeOutline } from "@tutor-advantage/shared-config/dist/storytimeView";

async function request(cycleId: string, suffix: string, method: "GET" | "PUT") {
  const token = (await cookies()).get("tutor_session")?.value;
  if (!token) throw new Error("กรุณาเข้าสู่ระบบ");
  const response = await fetch(LEARNING_URL + "/v1/book-cycles/" + encodeURIComponent(cycleId) + "/storytime" + suffix, {
    headers: { Authorization: "Bearer " + token }, cache: "no-store", method,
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
