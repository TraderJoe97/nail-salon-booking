import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Velvet & Gloss Nail Studio — Book Online or via WhatsApp",
  description:
    "Bespoke BIAB overlays, soft gel extensions, and custom nail artistry. Instant online booking, PayFast & EFT payments, and WhatsApp concierge.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Salon Admin",
  },
};

export const viewport: Viewport = {
  themeColor: "#9E4F5E",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-[#f5e6e8] selection:text-[#231b1c]">
        {children}
      </body>
    </html>
  );
}
