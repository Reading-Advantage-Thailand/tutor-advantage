import { defineRouting } from "next-intl/routing";

// The language travels with each Tutor launch and week-switch link.
export const routing = defineRouting({
  locales: ["th", "en"],
  defaultLocale: "th",
  localePrefix: "always",
  localeCookie: false,
});
