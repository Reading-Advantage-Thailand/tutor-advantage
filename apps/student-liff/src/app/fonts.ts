import localFont from "next/font/local";

// Student display and reading faces (redesign 2026-11, README §4.3).
// The vendored files remove the Google Fonts request from production builds.
// Their upstream sources and licenses are recorded in public/fonts.
export const kodchasan = localFont({
  src: [
    { path: "../../public/fonts/Kodchasan-SemiBold.woff2", weight: "600" },
    { path: "../../public/fonts/Kodchasan-Bold.woff2", weight: "700" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-kodchasan",
  fallback: ["Noto Sans Thai Looped", "Sukhumvit Set", "Thonburi", "Leelawadee UI", "Tahoma", "sans-serif"],
});

export const notoLooped = localFont({
  src: "../../public/fonts/NotoSansThaiLooped-Variable.woff2",
  weight: "400 600",
  display: "swap",
  variable: "--font-noto-thai-looped",
  fallback: ["Noto Sans Thai", "Sukhumvit Set", "Thonburi", "Leelawadee UI", "Tahoma", "sans-serif"],
});

export const quicksand = localFont({
  src: "../../public/fonts/Quicksand-Variable.woff2",
  weight: "400 700",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--font-quicksand",
});
