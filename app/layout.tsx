import type { Metadata } from "next";
import "./globals.css";
import { HOME_HEADLINE } from "@/lib/homeHeadline";
import { HISOKA_VERSION } from "@/lib/version";

export const metadata: Metadata = {
  title: `${HOME_HEADLINE} · hisoka v${HISOKA_VERSION}`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
