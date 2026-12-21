"use client";

import { useContext, useEffect, useRef, useState, type ComponentPropsWithoutRef } from "react";
import { GraphicsQualityContext } from "./GraphicsPreferences";
import type { WorldLoader } from "./types";
import styles from "./three.module.css";

type StageProps<State> = ComponentPropsWithoutRef<"div"> & {
  load: WorldLoader<State>;
  state: State;
  fallbackOnly?: boolean;
};

export function ThreeStage<State>({ load, state, className, children, fallbackOnly, ...attributes }: StageProps<State>) {
  const quality = useContext(GraphicsQualityContext);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const stage = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const liveState = useRef(state);
  useEffect(() => { liveState.current = state; }, [state]);

  useEffect(() => {
    const surface = mount.current;
    const root = stage.current;
    if (!surface || !root || !quality) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const projected = new Map<string, string>();
    const reducedMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    setStatus("loading");

    const clearAnchors = () => {
      for (const property of projected.keys()) root.style.removeProperty(property);
      projected.clear();
    };
    const project = (id: string, position: { x: number; y: number } | null) => {
      for (const axis of ["x", "y"] as const) {
        const property = `--anchor-${id}-${axis}`;
        if (!position) {
          if (projected.delete(property)) root.style.removeProperty(property);
          continue;
        }
        const css = `${position[axis].toFixed(1)}%`;
        if (projected.get(property) === css) continue;
        projected.set(property, css);
        root.style.setProperty(property, css);
      }
    };
    const start = async () => {
      try {
        const [{ mountWorld }, { default: factory }] = await Promise.all([import("./render"), load()]);
        if (cancelled) return;
        dispose = mountWorld({
          surface, quality, factory, motion: !reducedMotion,
          state: () => liveState.current,
          project,
          ready: () => setStatus("ready"),
          failed: () => {
            clearAnchors();
            setStatus("fallback");
          },
        });
      } catch {
        if (!cancelled) {
          clearAnchors();
          setStatus("fallback");
        }
      }
    };
    void start();

    return () => {
      cancelled = true;
      dispose?.();
      clearAnchors();
    };
  }, [load, quality]);

  return (
    <div {...attributes} ref={stage} className={[styles.stage, className].filter(Boolean).join(" ")}
      data-three={quality === null ? "fallback" : status}>
      <div ref={mount} className={styles.surface} aria-hidden="true" />
      {(!fallbackOnly || quality === null || status !== "ready") && children}
    </div>
  );
}
