import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import localFont from "next/font/local";
import { hasLocale } from "next-intl";
import { ThemeVolumeProvider } from "@tutor-advantage/ui/volume";
import { routing } from "@/i18n/routing";
import { StorytimeThemeSync } from "./theme-sync";
import "../globals.css";
import "../look.css";

// Reedy Universe 2.0 vendored fonts (zero Google Fonts requests).
// Preload ONLY Noto Sans Thai Looped (102.3 KB <= 110 KB LINE WebView budget);
// Kodchasan loads via @font-face with display: "swap" so initial preload stays under budget.
const notoLooped = localFont({
  src: "../look/fonts/NotoSansThaiLooped-Variable.woff2",
  weight: "400 600",
  variable: "--font-noto-thai-looped",
  display: "swap",
  preload: true,
  fallback: ["Noto Sans Thai", "Sukhumvit Set", "Thonburi", "Leelawadee UI", "Tahoma", "sans-serif"],
});

const kodchasan = localFont({
  src: [
    { path: "../look/fonts/Kodchasan-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../look/fonts/Kodchasan-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-kodchasan",
  display: "swap",
  preload: false,
  fallback: ["Noto Sans Thai Looped", "Sukhumvit Set", "Thonburi", "Leelawadee UI", "Tahoma", "sans-serif"],
});

const quicksand = localFont({
  src: "../look/fonts/Quicksand-Variable.woff2",
  weight: "400 700",
  variable: "--font-quicksand",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

/**
 * The root layout of the locale routes: it sets the document language and answers 404 for a
 * locale outside the routing config.
 * @param props.children The route content.
 * @param props.params The locale segment of the route.
 * @returns The document shell.
 */
export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${notoLooped.variable} ${kodchasan.variable} ${quicksand.variable}`}
    >
      <body className="font-sans antialiased bg-app text-fg [font-synthesis:none]">
        <StorytimeThemeSync />
        <ThemeVolumeProvider volume="storytime" className="min-h-dvh">
          {children}
        </ThemeVolumeProvider>
      </body>
    </html>
  );
}
