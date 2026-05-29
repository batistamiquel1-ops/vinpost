import { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "VinPost",
    short_name: "VinPost",
    description: "Inventory in. Posts out.",
    start_url: "/",
    display: "standalone",
    background_color: "#F3F6F8",
    theme_color: "#0F766E",
    orientation: "portrait-primary"
  };
}
