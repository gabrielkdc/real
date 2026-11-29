import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ChromaTap · Central Vecinal",
  description: "Panel de monitoreo de emergencias de la comunidad.",
  icons: {
    icon: "/chromatap-icon.png",
    apple: "/chromatap-icon.png",
  },
  openGraph: {
    title: "ChromaTap · Central Vecinal",
    description: "Panel de monitoreo de emergencias de la comunidad.",
    images: [
      {
        url: "/chromatap-banner.png",
        width: 1200,
        height: 630,
        alt: "ChromaTap",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ChromaTap · Central Vecinal",
    description: "Panel de monitoreo de emergencias de la comunidad.",
    images: ["/chromatap-banner.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
