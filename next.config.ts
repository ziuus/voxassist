import type { NextConfig } from "next";
const config: NextConfig = {
  // Public waitlist intentionally has no offline/PWA registration or clinical routes.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Cache-Control", value: "no-store, max-age=0" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Permissions-Policy", value: "microphone=(), camera=(), geolocation=()" },
      ],
    }];
  },
};
export default config;
