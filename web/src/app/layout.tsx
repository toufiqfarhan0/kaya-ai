import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SiteLens — Your site. Your drawings. Never guess.",
  description:
    "Verify equipment placement against drawings and purchase orders, reconcile gate deliveries, and capture cited site-walk updates.",
  openGraph: {
    title: "SiteLens — Construction Ground-Truth Inspection",
    description:
      "Prevent wrong-floor installs, stop gate short-shipments, and anchor Kaya Amber to verified purchase orders and CAD sheets.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "SiteLens — Your site. Your drawings. Never guess.",
    description:
      "Multimodal equipment, packing-slip, and site-walk verification backed by SQLite truth and Kaya Amber MCP.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={ibmPlexSans.variable}>
      <body className="font-sans bg-sl-canvas text-sl-ink antialiased selection:bg-sl-brand selection:text-white">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
