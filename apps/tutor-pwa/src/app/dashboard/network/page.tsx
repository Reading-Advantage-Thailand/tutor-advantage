import { cookies } from "next/headers";
import { FINANCE_URL, LEARNING_URL } from "@/lib/service-urls";
import { NetworkView } from "./network-view";
import type { NetworkResponse, TeamCoachingResponse } from "./network-data";

async function getNetworkData(token: string): Promise<NetworkResponse | null> {
  if (!token) return null;
  try {
    const res = await fetch(`${FINANCE_URL}/v1/tutors/network`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (error) {
    console.error("Failed to fetch network data:", error);
    return null;
  }
}

async function getTeamCoachingData(token: string): Promise<TeamCoachingResponse | null> {
  if (!token) return null;
  try {
    const res = await fetch(`${LEARNING_URL}/v1/tutors/team-coaching`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (error) {
    console.error("Failed to fetch team coaching data:", error);
    return null;
  }
}

export default async function NetworkPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("tutor_session")?.value || "";
  const [response, coaching] = await Promise.all([getNetworkData(token), getTeamCoachingData(token)]);

  return <NetworkView response={response} coaching={coaching} />;
}
