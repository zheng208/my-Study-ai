import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sql.js", "pdfjs-dist"],
};

export default nextConfig;
