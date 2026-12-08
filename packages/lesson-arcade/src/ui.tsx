"use client";

import { Settings } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { getArcadeAsset, type ArcadeGameId, type ArcadeItem } from "./contracts";
import { GraphicsQualityContext, useGraphicsPreferences } from "./three/GraphicsPreferences";
import type { QualityPreference } from "./three/quality";
import styles from "./ui.module.css";

export const asset = getArcadeAsset;
const GraphicsMenuContext = createContext<ReturnType<typeof useGraphicsPreferences> | null>(null);

export function GraphicsMenu() {
  const graphics = useContext(GraphicsMenuContext);
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  if (!graphics) return null;
  const { preference, changePreference } = graphics;
  return (
    <div ref={container} className={styles.graphics} onKeyDown={(event) => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        toggle.current?.focus();
      }
    }}>
      <button ref={toggle} type="button" className={styles.graphicsToggle} aria-label="ตั้งค่ากราฟิก"
        aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        <Settings size={19} aria-hidden="true" />
        <span className={styles.fallback} aria-hidden="true">2D</span>
      </button>
      {open && (
        <label id={id} className={styles.graphicsPanel}>
          กราฟิก
          <select value={preference} onChange={(event) => {
            changePreference(event.currentTarget.value as QualityPreference);
            setOpen(false);
            toggle.current?.focus({ preventScroll: true });
          }}>
            <option value="auto">อัตโนมัติ</option>
            <option value="low">ประหยัด</option>
            <option value="high">คมชัด</option>
            <option value="2d">ภาพ 2D</option>
          </select>
        </label>
      )}
    </div>
  );
}

export function Scene({ gameId, className, children, backdrop = true }: {
  gameId: ArcadeGameId;
  className?: string;
  children: ReactNode;
  backdrop?: boolean;
}) {
  const graphics = useGraphicsPreferences();
  return (
    <section className={[styles.scene, className].filter(Boolean).join(" ")} data-arcade-v3={gameId}>
      {backdrop && <picture className={styles.backdrop} aria-hidden="true">
        <source media="(min-width: 700px) and (orientation: landscape)" srcSet={asset(gameId, "wide")} />
        <img alt="" draggable={false} src={asset(gameId, "portrait")} />
      </picture>}
      <div className={styles.gameContent}>
        <GraphicsMenuContext.Provider value={graphics}>
          <GraphicsQualityContext.Provider value={graphics.quality}>{children}</GraphicsQualityContext.Provider>
        </GraphicsMenuContext.Provider>
      </div>
    </section>
  );
}

export function Prompt({ item, kind, audioEnabled }: {
  item?: ArcadeItem | null;
  kind: "sentence" | "vocabulary";
  audioEnabled: boolean;
}) {
  const thai = kind === "sentence"
    ? [item?.thaiTranslation, item?.translation].find((text) => text && /[\u0e00-\u0e7f]/u.test(text))
    : undefined;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrl = item?.audioUrl;

  const playAudio = useCallback(() => {
    if (audioEnabled && audioUrl) {
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.src = audioUrl;
      void audio.play()?.catch(() => undefined);
    }
  }, [audioEnabled, audioUrl]);

  useEffect(() => {
    if (kind === "sentence") playAudio();
    return () => audioRef.current?.pause();
  }, [item?.id, item?.term, kind, playAudio]);

  if (!item) return null;
  return (
    <span className={styles.prompt}>
      <span lang={thai ? "th" : "en"}>{thai ?? item.term}</span>
      {audioEnabled && audioUrl && (
        <button type="button" onClick={playAudio} className={styles.replay}>
          ฟัง
        </button>
      )}
    </span>
  );
}
