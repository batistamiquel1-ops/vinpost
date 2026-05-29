import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VinPost",
  description: "Inventory in. Posts out.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "VinPost",
    statusBarStyle: "default"
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
