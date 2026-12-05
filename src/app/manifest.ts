import type { MetadataRoute } from "next"

// Cores de `globals.css`: --primary (#0062ff) e --background (#f3f3f5).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Orbit CRM",
    short_name: "Orbit",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    lang: "pt-BR",
    theme_color: "#0062ff",
    background_color: "#f3f3f5",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  }
}
