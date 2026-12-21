// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PracticeProgress } from "../app/[locale]/tutor/[...path]/practice-progress";
import { usePartCompletion } from "../lib/part-completion";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const backHref = "https://student.example.test/classes/class?cycleId=cycle#storytime-activities";

function Song() {
  const record = usePartCompletion();
  return <button onClick={() => record("song")}>Finish song</button>;
}

function openSong(locale: string) {
  render(<PracticeProgress userId="learner" cycleId="cycle" week={1} part="song" completed={false} locale={locale} backHref={backHref}>
    <Song />
  </PracticeProgress>);
  fireEvent.click(screen.getByRole("button", { name: "Finish song" }));
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("Tutor activity completion", () => {
  it.each([[401, "en", "Return to Tutor class"], [403, "th", "กลับไปยังคลาส Tutor"]] as const)(
    "links the learner back to their class after a %i response (%s)", async (status, locale, label) => {
      const fetcher = vi.fn().mockResolvedValue(new Response(null, { status }));
      vi.stubGlobal("fetch", fetcher);
      openSong(locale);
      expect(await screen.findByRole("link", { name: label })).toHaveAttribute("href", backHref);
      expect(screen.queryByRole("button", { name: /Retry|ลองอีกครั้ง/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Finish song" }));
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(router.refresh).not.toHaveBeenCalled();
    },
  );

  it("lets the learner retry after an outage and saves the activity once", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    openSong("th");
    fireEvent.click(await screen.findByRole("button", { name: "ลองอีกครั้ง" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledOnce());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("+1 ดาว");
    expect(screen.getByRole("status")).toHaveTextContent("ร้องเพลงจบแล้ว!");
    fireEvent.click(screen.getByRole("button", { name: "Finish song" }));
    expect(fetcher).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "เก่งมาก ไปต่อเลย" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
