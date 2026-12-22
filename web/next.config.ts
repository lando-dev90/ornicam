import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // All images already have the right size.
  images: { unoptimized: true },
};

export default nextConfig;
