import type { MetadataRoute } from "next";

// CH1: installable PWA (docs/08). Opens straight into the owner app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Jansampark",
    short_name: "Jansampark",
    description: "आज की पोस्ट, एक टैप में मंज़ूर और शेयर",
    lang: "hi",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#faf8f4",
    theme_color: "#2b3a8c",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
