import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Cormorant_Garamond } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-serif",
  display: "swap",
});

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
    <html lang="en" className={`${plusJakarta.variable} ${cormorant.variable}`}>
      <body className="min-h-screen antialiased selection:bg-[#f5e6e8] selection:text-[#231b1c]">
        {children}
      </body>
    </html>
  );
}
