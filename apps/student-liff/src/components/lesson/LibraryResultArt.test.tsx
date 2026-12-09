// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { LibraryResultArt } from "./LibraryResultArt"

it.each([
  { outcome: "จบชั้นหนังสือแล้ว", correct: 4, stars: 0, mood: "partial" },
  { outcome: "โคมดับแล้ว", correct: 3, stars: 1, mood: "quiet" },
  { outcome: "จบชั้นหนังสือแล้ว", correct: 0, stars: 0, mood: "quiet" },
])("illustrates the earned streaks and rescued books even on a dark or skipped ending ($correct/$stars)", ({ outcome, correct, stars, mood }) => {
  const host = document.createElement("div")
  const result = { score: correct, correct, total: 6, durationMs: 10000,
    recap: [{ label: "ดาวที่จุดได้", value: String(stars) }] }
  host.innerHTML = renderToStaticMarkup(<LibraryResultArt result={result} outcome={outcome} />)
  expect(host.firstElementChild?.getAttribute("data-library-popup")).toBe(mood)
  expect(host.querySelectorAll("[data-volume]")).toHaveLength(correct)
  expect(host.querySelectorAll("[data-lit]")).toHaveLength(stars)
})
