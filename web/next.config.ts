import { readdirSync } from "node:fs";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // All images already have the right size.
  images: { unoptimized: true },
  // The drawings that exist, so a new one only needs a file. Read when the app is built.
  env: { DRAWN_BIRDS: readdirSync("public/birds").join(" ") },
};

export default nextConfig;
