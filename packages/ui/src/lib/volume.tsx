"use client";

import { createContext, useContext, type ReactNode } from "react";

export type ThemeVolume = "student" | "storytime" | "tutor" | "admin";

const ThemeVolumeContext = createContext<ThemeVolume>("student");

export interface ThemeVolumeProviderProps {
  volume: ThemeVolume;
  className?: string;
  children: ReactNode;
}

/**
 * Propagates the app's Volume Dial (`student` | `storytime` | `tutor` | `admin`)
 * so shared primitives adapt radius, clay ledge, typography, and touch floor cleanly.
 */
export function ThemeVolumeProvider({ volume, className, children }: ThemeVolumeProviderProps) {
  return (
    <ThemeVolumeContext.Provider value={volume}>
      <div data-volume={volume} className={className}>
        {children}
      </div>
    </ThemeVolumeContext.Provider>
  );
}

/** Returns the active Reedy Universe volume dial (defaults to `"student"`). */
export function useThemeVolume(): ThemeVolume {
  return useContext(ThemeVolumeContext);
}
