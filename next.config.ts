import type { NextConfig } from "next";
import path from "node:path";

const appRoot = __dirname;

const nextConfig: NextConfig = {
  outputFileTracingRoot: appRoot,
  // Offline/private-data caching is deliberately retired. The hand-written sw.js
  // only migrates existing clients; never generate/register a Workbox worker here.
  async headers() {
    return [
      "/", "/api/:path*", "/dashboard/:path*", "/recordings/:path*",
      "/settings/:path*", "/chat/:path*", "/login/:path*", "/sw.js",
    ].map((source) => ({
      source,
      headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
    }));
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "*.googleusercontent.com",
        pathname: "/**",
      },
    ],
  },
  turbopack: {
    root: appRoot,
    resolveAlias: {
      tailwindcss: path.join(appRoot, "node_modules/tailwindcss"),
    },
  },
  webpack: (config, { isServer }) => {
    config.resolve = config.resolve || {};
    const modules = config.resolve.modules || [];
    config.resolve.modules = [path.join(appRoot, "node_modules"), ...modules];
    
    // Vosk/Transformers fixes for production
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
      };
    }
    return config;
  },
};

export default nextConfig;
