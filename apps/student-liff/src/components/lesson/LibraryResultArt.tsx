import { getArcadeAsset } from "@tutor-advantage/lesson-arcade"
import type { LessonGameResult } from "../../lib/games/lessonGameResult"
import styles from "./LibraryResultArt.module.css"

/** A paper diorama of the actual round. The recap below provides its text equivalent. */
export function LibraryResultArt({ result, outcome }: { result: LessonGameResult; outcome: string }) {
  const saved = Math.min(10, Math.max(0, result.correct))
  const stars = Number(result.recap?.find(row => row.label === "ดาวที่จุดได้")?.value) || 0
  const dark = outcome === "โคมดับแล้ว" || saved === 0
  const mood = dark ? "quiet" : outcome === "ช่วยหนังสือครบทุกเล่ม!" ? "complete" : "partial"

  return (
    <div aria-hidden="true" className={styles.art} data-library-popup={mood}>
      <div className={styles.night} />
      <div className={styles.sky}>
        {[0, 1, 2].map(index => (
          <i key={index} className={styles.constellation} data-lit={index < stars || undefined}>
            <span />
          </i>
        ))}
      </div>
      <div className={styles.book}>
        {["left", "right"].map((side, i) => (
          <div key={side} className={styles.leaf} data-side={side}>
            <div className={styles.binding} />
            <div className={styles.paper} />
            <div className={styles.volumes}>
              {Array.from({ length: i ? Math.floor(saved / 2) : Math.ceil(saved / 2) }, (_, index) => (
                <i key={index} className={styles.volume} data-volume="" />
              ))}
            </div>
          </div>
        ))}
        <div className={styles.owl} style={{ backgroundImage: `url(${getArcadeAsset("enchanted-library", "cast")})` }} />
        <div className={styles.ribbon} />
      </div>
    </div>
  )
}
