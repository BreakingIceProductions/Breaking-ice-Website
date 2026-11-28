import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Family Budget",
    short_name: "Budget",
    description: "Our family's money, at a glance.",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f2f7",
    theme_color: "#f2f2f7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Scan a receipt", short_name: "Scan", url: "/scan", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Add an expense", short_name: "Add", url: "/activity?add=1", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
