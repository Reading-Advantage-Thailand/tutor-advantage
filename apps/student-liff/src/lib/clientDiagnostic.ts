const breadcrumbs = ["liff_init_start", "liff_init_success", "auth_exchange_start", "auth_exchange_success"];
const stages = [...breadcrumbs, "liff_init_error", "auth_exchange_error", "auth_exchange_failed", "no_id_token",
  "dev_auth_profile_error", "fetchWithAuth"];
const sections = ["home", "api", "classes", "courses", "dashboard", "login", "profile", "payment", "enroll",
  "consent", "guardian", "chat", "lesson", "study", "progress", "schedule", "notifications", "support", "voice-practice"];

function member(value: unknown, allowed: string[]) {
  return typeof value === "string" && allowed.includes(value) ? value : undefined;
}

function pageSection(url: unknown) {
  if (typeof url !== "string") return undefined;
  try {
    const path = new URL(url, "https://student.invalid").pathname;
    return member(path.split("/")[1] || "home", sections);
  } catch { return undefined; }
}

/** Apply at both boundaries. Older clients can submit full URLs or errors; logs only need categories. */
export function clientDiagnostic(value: unknown) {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const stage = member(input.stage, stages) ?? "unknown";
  return {
    stage, level: breadcrumbs.includes(stage) ? "info" : "error",
    section: member(input.section, sections) ?? pageSection(input.url),
    status: typeof input.status === "number" && Number.isInteger(input.status) && input.status >= 100 && input.status <= 599 ? input.status : undefined,
    kind: member(input.kind, ["network", "auth", "config", "unknown"]),
    service: member(input.service, ["learning", "finance", "identity"]),
    isInLine: typeof input.isInLine === "boolean" ? input.isInLine : undefined,
    isInClient: typeof input.isInClient === "boolean" ? input.isInClient : undefined,
    isLoggedIn: typeof input.isLoggedIn === "boolean" ? input.isLoggedIn : undefined,
    useMock: typeof input.useMock === "boolean" ? input.useMock : undefined,
  };
}
