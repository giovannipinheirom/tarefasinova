import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // App interno e 100% autenticado: todas as páginas são dinâmicas (dependem da sessão).
  experimental: {
    // importação de planilhas de clientes (até 3 MB + margem). Anexos vão direto ao Storage.
    serverActions: { bodySizeLimit: "4mb" },
  },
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
