// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ThemeVolumeProvider } from "../lib/volume";
import { AdventurePathMap } from "./AdventurePathMap";
import { PathNode } from "./PathNode";
import { StreakPill } from "./StreakPill";
import { StarProgressBar } from "./StarProgressBar";
import { CelebrationOverlay } from "./CelebrationOverlay";
import { ReedyMascot } from "./ReedyMascot";
import { ThaiText } from "./ThaiText";

afterEach(cleanup);

describe("@tutor-advantage/ui edtech kit", () => {
  it("renders AdventurePathMap with semantic list, SVG connector, and mascot slot", () => {
    const onNodeSelect = vi.fn();
    const { container } = render(
      <ThemeVolumeProvider volume="student">
        <AdventurePathMap
          onNodeSelect={onNodeSelect}
          mascotSlot={<span data-testid="reedy-anchor">Reedy</span>}
          units={[
            {
              id: "u1",
              title: "หน่วยที่ 1",
              biomeTint: "meadow",
              nodes: [
                { id: "n1", title: "บทที่ 1", kind: "lesson", state: "done", starsEarned: 3 },
                { id: "n2", title: "บทที่ 2", kind: "storytime", state: "current" },
                { id: "n3", title: "บทที่ 3", kind: "voice", state: "locked" },
              ],
            },
          ]}
        />
      </ThemeVolumeProvider>,
    );

    expect(container.querySelector("ol")).toBeTruthy();
    expect(container.querySelectorAll("svg path[stroke-dasharray]").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("reedy-anchor")).toBeTruthy();

    // Locked node remains gently tappable so UI can explain how to unlock.
    fireEvent.click(screen.getByRole("button", { name: /บทที่ 3/ }));
    expect(onNodeSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "n3", state: "locked" }));
  });

  it("renders live PathNode dot + Thai label", () => {
    render(<PathNode id="live-1" title="ห้องเรียนสด" kind="live" state="live" />);
    expect(screen.getByText("สดตอนนี้")).toBeTruthy();
  });

  it("hides StreakPill completely when weeks <= 0", () => {
    const { container, rerender } = render(<StreakPill weeks={0} />);
    expect(container.firstChild).toBeNull();

    rerender(<StreakPill weeks={4} />);
    expect(screen.getByText("4 สัปดาห์ต่อเนื่อง")).toBeTruthy();
    expect(container.querySelector("[data-reward-group='sunshine']")).toBeTruthy();
  });

  it("renders StarProgressBar using GPU scaleX transform (never animates width)", () => {
    render(<StarProgressBar value={2} max={4} label="สัปดาห์นี้ 2 จาก 4" showText />);
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("2");
    expect(bar.getAttribute("aria-valuemax")).toBe("4");
    const fill = bar.firstElementChild as HTMLElement;
    expect(fill.style.transform).toBe("scaleX(0.5)");
  });

  it("renders CelebrationOverlay banner and fullscreen variants cleanly", () => {
    const onPrimary = vi.fn();
    render(
      <CelebrationOverlay
        open
        variant="fullscreen"
        title="จบสัปดาห์ที่ 1 แล้ว"
        rewardChip="+3 ดาว"
        primaryAction={{ label: "ไปต่อเลย", onClick: onPrimary }}
      />,
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("+3 ดาว")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ไปต่อเลย" }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it("renders all 5 Reedy mini moods, voice states, and warns inside admin volume", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container, rerender } = render(
      <>
        {(["happy", "oops", "calm", "sleepy", "cheer"] as const).map((mood) => (
          <ReedyMascot key={mood} mood={mood} />
        ))}
        <ReedyMascot variant="voice" state="listening" level={0.6} />
      </>,
    );
    expect(container.querySelectorAll("[data-mood]").length).toBe(5);
    expect(container.querySelector("[data-state='listening']")).toBeTruthy();
    expect(warnSpy).not.toHaveBeenCalled();

    rerender(
      <ThemeVolumeProvider volume="admin">
        <ReedyMascot mood="happy" />
      </ThemeVolumeProvider>,
    );
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("renders ThaiText numeric role with reading face + tabular-nums and phraseBreak spans", () => {
    const { container } = render(
      <>
        <ThaiText role="numeric">1,250</ThaiText>
        <ThaiText role="display" nowrapPhrases={["เรียนภาษาอังกฤษ", "กับติวเตอร์"]} />
      </>,
    );
    const numEl = screen.getByText("1,250");
    expect(numEl.className).toContain("font-sans");
    expect(numEl.className).toContain("tabular-nums");
    expect(container.querySelectorAll("h1 .whitespace-nowrap").length).toBe(2);
  });
});
