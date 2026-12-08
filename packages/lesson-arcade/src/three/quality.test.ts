import { describe, expect, it } from "vitest";
import { getDrawingSize, qualityProfiles, resolveGraphicsQuality } from "./quality";

describe("arcade quality preference", () => {
  it("defaults to low when a touch device does not report memory", () => {
    expect(resolveGraphicsQuality("auto", { touch: true, cores: 8 })).toBe("low");
  });

  it("uses low for limited memory, limited cores or data-saving", () => {
    expect(resolveGraphicsQuality("auto", { touch: true, memoryGb: 4, cores: 8 })).toBe("low");
    expect(resolveGraphicsQuality("auto", { touch: false, memoryGb: 8, cores: 4 })).toBe("low");
    expect(resolveGraphicsQuality("auto", { touch: false, memoryGb: 8, cores: 8, saveData: true })).toBe("low");
    expect(resolveGraphicsQuality("auto", { touch: true, memoryGb: 8, cores: 8 })).toBe("high");
  });

  it("honors manual choices independently of device hints", () => {
    expect(resolveGraphicsQuality("high", { touch: true, memoryGb: 2 })).toBe("high");
    expect(resolveGraphicsQuality("low", { touch: false, memoryGb: 8, cores: 8 })).toBe("low");
    expect(resolveGraphicsQuality("2d", { touch: false, memoryGb: 8 })).toBeNull();
  });
});

describe("drawing buffer budget", () => {
  it("reduces the actual drawing buffer on a high-DPI phone", () => {
    const low = getDrawingSize(320, 568, 3, "low");
    const high = getDrawingSize(320, 568, 3, "high");
    expect(low).toEqual({ width: 224, height: 397 });
    expect(high).toEqual({ width: 480, height: 852 });
    expect(low.width * low.height).toBeLessThan(high.width * high.height / 3);
  });

  it("caps pixel area even on a 4K projector", () => {
    for (const quality of ["low", "high"] as const) {
      const { width, height } = getDrawingSize(3840, 2160, 2, quality);
      expect(width * height).toBeLessThanOrEqual(qualityProfiles[quality].maxPixels);
      expect(width / height).toBeCloseTo(16 / 9, 2);
    }
  });
});
