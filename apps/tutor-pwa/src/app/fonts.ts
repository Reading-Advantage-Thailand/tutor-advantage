import localFont from "next/font/local";

/**
 * Tutor display and reading faces (redesign 2026-11, README §4).
 * The vendored files remove the Google Fonts request from production builds.
 * Their upstream sources and licenses are recorded in public/fonts.
 */
export const kodchasan = localFont({
  src: "../../public/fonts/Kodchasan-SemiBold.woff2",
  weight: "600",
  display: "swap",
  preload: false,
  variable: "--font-kodchasan",
  fallback: ["Noto Sans Thai", "Sukhumvit Set", "Thonburi", "Leelawadee UI", "Tahoma", "sans-serif"],
});

export const notoThai = localFont({
  src: "../../public/fonts/NotoSansThai-Variable.woff2",
  weight: "400 600",
  display: "swap",
  variable: "--font-noto-thai",
  fallback: ["Sukhumvit Set", "Thonburi", "Leelawadee UI", "Tahoma", "sans-serif"],
});

export const quicksand = localFont({
  src: "../../public/fonts/Quicksand-Variable.woff2",
  weight: "400 700",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--font-quicksand",
});
