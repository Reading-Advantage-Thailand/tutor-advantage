// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StorytimeOutline, StorytimePart } from "@tutor-advantage/shared-config/dist/storytimeView";
import { StorytimeActivities } from "./StorytimeActivities";

const mocks = vi.hoisted(() => ({ outline: vi.fn(), profile: vi.fn(), refetch: vi.fn() }));
vi.mock("@/lib/cachedResource", () => ({ useCachedResource: () => ({ data: mocks.outline(), refetch: mocks.refetch }) }));
vi.mock("../../../../lib/api", () => ({ fetchWithAuth: vi.fn() }));
vi.mock("../../../../components/providers/LiffProvider", () => ({ useLiff: () => ({ profile: mocks.profile() }) }));
// The workspace's default @ alias points to tutor-pwa. Use the actual student submit button.
vi.mock("@/components/ui/button", () => import("../../../../components/ui/button"));
vi.mock("../../../../components/mobile", async () => ({
  Surface: (await import("../../../../components/mobile/Surface")).Surface,
  ProgressBar: (await import("../../../../components/mobile/ProgressBar")).ProgressBar,
  BottomSheet: ({ open, children }: { open: boolean; children: ReactNode }) => open ? <div role="dialog">{children}</div> : null,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const allParts: StorytimePart[] = ["book", "decodable", "song"];
const cycleId = "course-cycle";
function outline(completed: StorytimePart[][], unavailable: number[] = []): StorytimeOutline {
  return {
    role: "student", classId: "class", cycleId,
    weeks: [
      ...completed.map((completedParts, index) => ({
        week: index + 1, title: `Story ${index + 1}`, kind: "teach" as const,
        launchable: !unavailable.includes(index + 1), completedParts, taughtDays: [], reviewWeeks: [],
      })),
      { week: 8, title: "Unit 1 Review", kind: "review", launchable: true, completedParts: [], taughtDays: [], reviewWeeks: [1, 2] },
    ],
  };
}

let host: HTMLDivElement;
let root: Root;
function render(data: StorytimeOutline) {
  mocks.outline.mockReturnValue(data);
  act(() => root.render(<StorytimeActivities cycleId={data.cycleId} />));
}
function submitButtons() {
  return Array.from(host.querySelectorAll<HTMLButtonElement>('form button[type="submit"]'));
}
function chooseWeek(week: number) {
  act(() => host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click());
  act(() => host.querySelectorAll<HTMLButtonElement>('[role="dialog"] li button')[week - 1].click());
}
function submit(button: HTMLButtonElement) {
  let sent: { method: string; path: string; fields: [string, FormDataEntryValue][] } | undefined;
  // The app is allowed to cancel a duplicate. Intercept at document level after React
  // has handled the real button click, without letting jsdom navigate away.
  document.addEventListener("submit", event => {
    const form = event.target as HTMLFormElement;
    if (!event.defaultPrevented) {
      sent = { method: form.method, path: new URL(form.action).pathname, fields: [...new FormData(form, event.submitter).entries()] };
    }
    event.preventDefault();
  }, { once: true });
  act(() => button.click());
  return sent;
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  mocks.profile.mockReturnValue({ userId: "reader" });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("opens the first unfinished activity in an available week and submits only the tapped activity", () => {
  render(outline([allParts, [], ["book"]], [2]));
  expect(host.querySelector("h3")?.textContent).toBe("Story 3");
  const buttons = submitButtons();
  expect(buttons.map(button => button.value)).toEqual(["decodable", "book", "song"]);
  expect(submit(buttons[2])).toEqual({
    method: "post", path: "/api/storytime/enter",
    fields: [["cycleId", cycleId], ["week", "3"], ["locale", "th"], ["part", "song"]],
  });
  expect(submit(buttons[0])).toBeUndefined();
  act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
  expect(mocks.refetch).toHaveBeenCalledOnce();
  expect(submit(buttons[0])?.fields).toContainEqual(["part", "decodable"]);
});

it("opens review after the published activities are complete and omits part from its POST", () => {
  render(outline(Array.from({ length: 7 }, () => allParts)));
  expect(host.querySelector("h3")?.textContent).toBe("สัปดาห์ทบทวน");
  const buttons = submitButtons();
  expect(buttons).toHaveLength(1);
  expect(submit(buttons[0])).toEqual({
    method: "post", path: "/api/storytime/enter",
    fields: [["cycleId", cycleId], ["week", "8"], ["locale", "th"]],
  });
});

it("opens the current calendar week, allows replay, and restores the class week on a new visit", () => {
  const data = { ...outline([[], [], allParts]), currentWeek: 3 };
  render(data);
  expect(host.querySelector("h3")?.textContent).toBe("Story 3");
  chooseWeek(1);
  expect(host.querySelector("h3")?.textContent).toBe("Story 1");
  const language = host.querySelector("select")!;
  act(() => {
    language.value = "en";
    language.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(submit(submitButtons()[0])?.fields).toEqual([["cycleId", cycleId], ["week", "1"], ["locale", "en"], ["part", "book"]]);
  act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
  expect(host.querySelector("h3")?.textContent).toBe("Story 3");
  chooseWeek(2);
  act(() => root.render(null));
  render(data);
  expect(host.querySelector("h3")?.textContent).toBe("Story 3");
  expect(host.querySelector("select")?.value).toBe("en");
  mocks.profile.mockReturnValue({ userId: "different-reader" });
  render(data);
  expect(host.querySelector("h3")?.textContent).toBe("Story 3");
  expect(host.querySelector("select")?.value).toBe("th");
});

it("keeps a manual selection during the visit and never defaults to an unavailable week", () => {
  render({ ...outline([[], ["book", "song"], []], [3]), currentWeek: 3 });
  expect(host.querySelector("h3")?.textContent).toBe("Story 1");
  chooseWeek(2);
  expect(submitButtons()[0].value).toBe("decodable");
  render(outline([[], allParts]));
  expect(host.querySelector("h3")?.textContent).toBe("Story 2");
});
