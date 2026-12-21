"use client";

import { useEffect, useState } from "react";

/**
 * SSR-safe reduced-motion detector.
 * Initial snapshot is `false` so SSR HTML and first client paint hydrate identically.
 * Subscribes with `addEventListener("change")` and falls back to legacy `addListener`
 * for older LINE / iOS WebViews.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);

    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    }
    // Legacy WebView fallback
    if (typeof query.addListener === "function") {
      query.addListener(onChange);
      return () => query.removeListener(onChange);
    }
    return undefined;
  }, []);

  return reduced;
}
