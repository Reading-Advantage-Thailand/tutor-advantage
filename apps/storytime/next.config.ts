import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  outputFileTracingIncludes: { "/*": ["./content/l2/*.json", "./app/look/fonts/OFL-*.txt"] },
  transpilePackages: ["@tutor-advantage/design-tokens", "@tutor-advantage/ui"],
  async headers() {
    return [{
      source: "/:locale/tutor/:path*",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    }];
  },
};

export default createNextIntlPlugin()(config);
