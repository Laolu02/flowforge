import type { NextConfig } from "next";

const rawApiUrl = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const apiUrl = rawApiUrl.replace(/\/+$/, "");

if (process.env.NODE_ENV === "production" && apiUrl === "http://localhost:4000") {
  console.warn("[flowforge] API_URL is not configured for production; /api requests will target localhost.");
}

const nextConfig: NextConfig = {
  transpilePackages: ["@flowforge/contracts", "@flowforge/node-definitions"],
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  }
};

export default nextConfig;
