import type { NextConfig } from "next";
import dotenv from "dotenv";
import path from "path";

// Load root .env so admin-console shares the same JWT_SECRET as microservices
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  transpilePackages: ["@tutor-advantage/ui", "@tutor-advantage/api-client"],
  // The Next dev badge sat on top of the mobile tab bar / page actions.
  devIndicators: false,
  experimental: {
    // Tree-shake icon barrels (only the icons used are bundled).
    optimizePackageImports: ["lucide-react"],
  },
  async headers() {
    // Skip security headers in development — they block Next.js HMR / Turbopack
    if (isDev) return [];

    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: https:",
              "connect-src 'self' https://accounts.google.com",
              "frame-ancestors 'none'",
            ].join("; "),
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
