"use client";

import { createContext, useEffect, useState } from "react";
import {
  measureGraphicsDevice, readGraphicsPreference, resolveGraphicsQuality, writeGraphicsPreference,
  type GraphicsQuality, type QualityPreference,
} from "./quality";

export const GraphicsQualityContext = createContext<GraphicsQuality | null | undefined>(undefined);

export function useGraphicsPreferences() {
  const [preference, setPreference] = useState<QualityPreference>("auto");
  const [device, setDevice] = useState<ReturnType<typeof measureGraphicsDevice> | null>(null);

  useEffect(() => {
    setDevice(measureGraphicsDevice());
    setPreference(readGraphicsPreference());
  }, []);

  return {
    preference,
    quality: device ? resolveGraphicsQuality(preference, device) : undefined,
    changePreference(value: QualityPreference) {
      setPreference(value);
      writeGraphicsPreference(value);
    },
  };
}
