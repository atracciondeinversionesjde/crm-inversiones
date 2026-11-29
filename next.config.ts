import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Todas las páginas dependen de la sesión del usuario: se generan en cada solicitud.
  serverExternalPackages: [],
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
