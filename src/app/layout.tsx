import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AquaSentinel · Water Quality Intelligence",
  description:
    "Live water-quality monitoring for an IoT sensor kit, with safe/unsafe classification, treatment recommendations and an AI assistant.",
};

export const viewport: Viewport = {
  themeColor: "#f7fbfe",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
