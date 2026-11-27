import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emit a self-contained server bundle for Docker / Cloud Run.
  output: "standalone",
};

export default nextConfig;
