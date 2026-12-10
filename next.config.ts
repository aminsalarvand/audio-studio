
import type { NextConfig } from "next";

const isGithubActions = process.env.GITHUB_ACTIONS === "true";

const nextConfig: NextConfig = {
  cacheComponents: !isGithubActions,
  partialPrefetching: !isGithubActions,

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

  ...(isGithubActions && {
    output: "export",
    basePath: "/audio-studio",
    assetPrefix: "/audio-studio/",
  }),

  images: {
    unoptimized: true,
  },
};

export default nextConfig;
