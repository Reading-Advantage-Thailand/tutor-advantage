"use client";

import { ThemeVolumeProvider } from "@tutor-advantage/ui/volume";
import { ThemeProvider as NextThemesProvider } from "next-themes";

/** Light/dark via the `dark` class; follows the OS by default, pinned to the admin volume dial. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="ta-theme"
    >
      <ThemeVolumeProvider volume="admin" className="min-h-dvh">
        {children}
      </ThemeVolumeProvider>
    </NextThemesProvider>
  );
}
