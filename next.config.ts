
import type { NextConfig } from "next";

const isGithubActions = process.env.GITHUB_ACTIONS === "true";

const nextConfig: NextConfig = {
  output: "export",

  ...(isGithubActions && {
    basePath: "/audio-studio",
    assetPrefix: "/audio-studio/",
  }),

  images: {
    unoptimized: true,
  },
};

export default nextConfig;
