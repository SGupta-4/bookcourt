import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/trials/**": ["./content/voices/**/*.wav"],
  },
};
export default config;
