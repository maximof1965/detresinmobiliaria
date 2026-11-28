import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Optimizacion de Vercel: cada foto se entrega en WebP y al ancho que
    // necesita cada pantalla, en lugar del archivo original completo.
    // Ajustes pensados para el limite gratuito (5.000 transformaciones/mes):
    // pocos anchos posibles, una sola calidad y cache de 31 dias (las fotos
    // subidas nunca cambian en la misma URL).
    deviceSizes: [640, 828, 1080, 1600, 2048],
    imageSizes: [128, 256, 384],
    qualities: [75],
    formats: ["image/webp"],
    minimumCacheTTL: 2678400,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lgoffcddmqocsyegbfhn.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
};

export default nextConfig;
