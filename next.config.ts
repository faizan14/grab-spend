import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // Keep seed JSON + SQL migrations inside serverless traces for Vercel.
  outputFileTracingIncludes: {
    "/api/**": ["./data/**/*", "./migrations/**/*"],
    "/*": ["./data/**/*", "./migrations/**/*"],
    "/bank": ["./data/**/*", "./migrations/**/*"],
  },
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias ?? {}),
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
};

export default nextConfig;
