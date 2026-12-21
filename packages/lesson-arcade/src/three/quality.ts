export type QualityPreference = "auto" | "low" | "high" | "2d";
export type GraphicsQuality = "low" | "high";

const STORAGE_KEY = "lesson-arcade.graphics";

export const qualityProfiles = {
  low: { fps: 24, maxRatio: 0.7, maxPixels: 250_000, antialias: false },
  high: { fps: 60, maxRatio: 1.5, maxPixels: 1_400_000, antialias: true },
} as const;

type DeviceHints = {
  touch: boolean;
  saveData?: boolean;
  memoryGb?: number;
  cores?: number;
};

export function resolveGraphicsQuality(preference: QualityPreference, hints: DeviceHints): GraphicsQuality | null {
  if (preference === "2d") return null;
  if (preference !== "auto") return preference;
  return hints.saveData || (hints.memoryGb !== undefined && hints.memoryGb <= 4)
    || (hints.cores !== undefined && hints.cores <= 4)
    || (hints.touch && hints.memoryGb === undefined) ? "low" : "high";
}

export function measureGraphicsDevice(): DeviceHints {
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return {
    touch: typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches,
    memoryGb: device.deviceMemory,
    cores: device.hardwareConcurrency,
    saveData: device.connection?.saveData,
  };
}

export function readGraphicsPreference(): QualityPreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "low" || stored === "high" || stored === "2d" ? stored : "auto";
  } catch {
    return "auto";
  }
}

export function writeGraphicsPreference(value: QualityPreference) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // The selection still applies in this round when storage is unavailable.
  }
}

export function getDrawingSize(width: number, height: number, deviceRatio: number, quality: GraphicsQuality) {
  const profile = qualityProfiles[quality];
  const scale = Math.min(deviceRatio, profile.maxRatio, Math.sqrt(profile.maxPixels / (width * height)));
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}
