// Utilities & Volume Context
export { cn } from "./lib/cn";
export {
  ThemeVolumeProvider,
  useThemeVolume,
  type ThemeVolume,
  type ThemeVolumeProviderProps,
} from "./lib/volume";
export {
  NBSP,
  noOrphan,
  keepTimesTogether,
  createThaiTextFormatter,
  COMMON_THAI_PHRASES,
  STUDENT_TUTOR_SHARED_PHRASES,
  STUDENT_THAI_PHRASES,
  TUTOR_THAI_PHRASES,
  ADMIN_THAI_PHRASES,
  UI_THAI_PHRASES,
  keepThaiWords,
  thaiCopy,
  thaiLabel,
  bilingualCopy,
  type ThaiTextFormatter,
} from "./lib/thaiText";

// Brand Icons
export { BrandMark, type BrandMarkProps } from "./icons/BrandMark";
export { LineIcon, type LineIconProps } from "./icons/LineIcon";

// Core Primitives (server-safe: SurfaceCard, StatusBadge, Chip, StatStrip, Notice, Skeleton, PageHeader, AppBar, TabBar)
export * from "./primitives/index";

// EdTech & Gamification Kit (server-safe: ThaiText, StreakPill, StarProgressBar)
export * from "./edtech/index";

// Client Hooks
export * from "./hooks/index";
