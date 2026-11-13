import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // App interno e 100% autenticado: todas as páginas são dinâmicas (dependem da sessão).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
