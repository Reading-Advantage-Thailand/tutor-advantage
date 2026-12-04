/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StorytimeReader } from "../app/[locale]/st/[level]/[week]/reader";
import week from "../content/l2/w01.json";

const labels = {
  readToMe: "Read it to me", myTurn: "My turn", slow: "Slow", previousPage: "Previous page",
  nextPage: "Next page", audioError: "Sound could not be played", finished: "Book finished",
};
const readAlong = week.books.find(entry => entry.kind === "readalong")!;
const wordClips = Object.fromEntries(Object.entries(readAlong.audio.wordClips)
  .filter((entry): entry is [string, string] => typeof entry[1] === "string"));
const book = { ...readAlong, audio: { ...readAlong.audio, wordClips } };
const signed = (file: string) => `https://media.example.test/${file}?signature=test`;
const mediaUrls = Object.fromEntries([
  ...book.pages.map(page => page.image.file),
  book.audio.file, book.audio.slowFile, ...Object.values(book.audio.wordClips),
].map(file => [file, signed(file)]));

function open(locale = "en") {
  return render(<StorytimeReader book={book} locale={locale} labels={labels}
    tutorBar={{ label: "Page and reading controls", listen: "Listen" }} mediaUrls={mediaUrls} />);
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Tutor mobile read-along", () => {
  it("places previous and next around the three modes and waits for the new page's picture", () => {
    const { container } = open();
    const group = screen.getByRole("group", { name: "Page and reading controls" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map(button => button.getAttribute("aria-label") ?? button.textContent)).toEqual([
      labels.previousPage, "Listen", labels.myTurn, labels.slow, labels.nextPage,
    ]);
    const count = container.querySelector("[data-page-count]");
    const picture = () => container.querySelector("[data-page-content] img");
    expect(count).toHaveTextContent(`1/${book.pages.length}`);
    expect(buttons[0]).toBeDisabled();
    expect(picture()).toHaveAttribute("src", mediaUrls[book.pages[0].image.file]);
    fireEvent.click(buttons[4]);
    expect(count).toHaveTextContent(`1/${book.pages.length}`);
    fireEvent.load(container.querySelector("img[hidden]")!);
    expect(count).toHaveTextContent(`2/${book.pages.length}`);
    expect(picture()).toHaveAttribute("src", mediaUrls[book.pages[1].image.file]);
    fireEvent.click(buttons[0]);
    expect(count).toHaveTextContent(`1/${book.pages.length}`);
  });

  it("plays a tapped word only in My turn and stops its clip when the learner leaves the page", () => {
    const { container } = open("th");
    const word = container.querySelector<HTMLElement>('[data-word="0"]')!;
    expect(word.closest("[lang]")).toHaveAttribute("lang", "en");
    fireEvent.click(word);
    fireEvent.click(screen.getByRole("button", { name: labels.myTurn }));
    expect(screen.getByRole("button", { name: labels.myTurn })).toHaveAttribute("aria-pressed", "true");
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    fireEvent.click(word);
    const clip = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts[0] as HTMLAudioElement;
    expect(clip.src).toBe(mediaUrls[book.audio.wordClips.hello]);
    expect(clip).not.toBe(container.querySelector("audio"));
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    fireEvent.click(screen.getByRole("button", { name: labels.nextPage }));
    expect(vi.mocked(HTMLMediaElement.prototype.pause).mock.contexts).toContain(clip);
  });

  it("seeks the real slow track to the displayed page and cancels its pending seek on a page turn", () => {
    const { container } = open();
    const audio = container.querySelector("audio")!;
    fireEvent.click(screen.getByRole("button", { name: labels.nextPage }));
    fireEvent.load(container.querySelector("img[hidden]")!);
    const pageTwo = book.audio.slowSentences.find(sentence => sentence.page === 2)!;
    fireEvent.click(screen.getByRole("button", { name: labels.slow }));
    expect(audio.src).toBe(mediaUrls[book.audio.slowFile]);
    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBeCloseTo(pageTwo.startTime - 0.05);
    expect(audio.playbackRate).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: labels.slow }));
    fireEvent.click(screen.getByRole("button", { name: labels.previousPage }));
    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(0);
  });
});
