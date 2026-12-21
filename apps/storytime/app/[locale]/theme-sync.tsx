"use client";

import { useEffect } from "react";

const THEME_STORAGE_KEY = "storytime-theme";

/**
 * Keeps the Night-Green `.dark` class in sync with an explicit Storytime preference
 * or the device color scheme without injecting an inline `<script>` under strict CSP.
 */
export function StorytimeThemeSync() {
  useEffect(() => {
    const root = document.documentElement;
    const apply = (dark: boolean) => {
      root.classList.toggle("dark", dark);
    };

    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark" || saved === "light") {
        apply(saved === "dark");
        return;
      }
    } catch {
      // Storage unavailable inside restricted WebViews — fall back to system preference.
    }

    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    apply(query.matches);
    const onChange = (event: MediaQueryListEvent) => apply(event.matches);
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    }
    query.addListener?.(onChange);
    return () => query.removeListener?.(onChange);
  }, []);

  return null;
}
