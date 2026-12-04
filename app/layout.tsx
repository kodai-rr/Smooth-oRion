import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Smooth Orion",
  description: "A private studio for thinking, listening, and skimming the solar system.",
  applicationName: "Smooth Orion",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Smooth Orion", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#07131c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body className={jakarta.className}>{children}</body>
    </html>
  );
}
