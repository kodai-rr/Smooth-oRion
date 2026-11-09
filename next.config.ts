import type { NextConfig } from "next";
import { assertCleanDependencies } from "./lib/supply";

assertCleanDependencies();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  output: "standalone",
};

export default nextConfig;
