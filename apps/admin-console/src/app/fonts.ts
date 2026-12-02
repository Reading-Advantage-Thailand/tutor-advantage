import localFont from "next/font/local";

/**
 * Admin reading face (redesign 2026-11, README §4). This is the same official
 * Noto Sans Thai variable font used by the Tutor app, with its OFL license in
 * public/fonts. The CSS variable feeds the semantic --font-body token.
 */
export const notoThai = localFont({
  src: "../../public/fonts/NotoSansThai-Variable.woff2",
  weight: "400 600",
  display: "swap",
  variable: "--font-noto-thai",
  fallback: ["Sukhumvit Set", "Thonburi", "Leelawadee UI", "Tahoma", "sans-serif"],
});
