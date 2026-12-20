import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["mediabunny"],
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: Object.entries({
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
        }).map(([key, value]) => ({ key, value })),
      },
    ];
  },
};
export default config;
