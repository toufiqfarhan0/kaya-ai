import type { Metadata } from "next";
import { Geist_Mono, Inter, Space_Grotesk } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-geist-mono",
  display: "swap",
});

const interDeck = Inter({
  subsets: ["latin"],
  weight: ["500", "700", "800", "900"],
  variable: "--font-inter-deck",
  display: "swap",
});

const spaceGroteskDeck = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-deck",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SiteLens — Verify sites. Match specs. Stop rework.",
  description:
    "Ground-truth construction inspection workbench verifying site photos, packing slips, and walkdown memos against POs and CAD zones.",
  openGraph: {
    title: "SiteLens — Construction Ground-Truth Inspection",
    description:
      "Prevent wrong-floor installs, stop gate short-shipments, and anchor Kaya Amber to verified purchase orders and CAD sheets.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "SiteLens — Verify sites. Match specs. Stop rework.",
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
    <html
      lang="en"
      className={`${geistMono.variable} ${interDeck.variable} ${spaceGroteskDeck.variable}`}
    >
      <head>
        <link
          href="https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans bg-sl-canvas text-sl-ink antialiased">
        <Providers>{children}</Providers>
        <script
          dangerouslySetInnerHTML={{
            __html: `window.hallmarkSlots = (m) => { for (const [k, v] of Object.entries(m)) { const s = document.querySelector('[data-slot="' + k + '"]'); if (!s) continue; const im = new Image(); im.src = typeof v === 'string' ? v : v.src; im.alt = (typeof v === 'object' && v.alt) || s.dataset.alt || ''; s.querySelectorAll(':scope > img').forEach((o) => o.remove()); s.prepend(im); } }; document.querySelectorAll('[data-slot] img').forEach((i) => { if (i.complete && !i.naturalWidth) i.remove(); else i.addEventListener('error', () => i.remove(), { once: true }); });`,
          }}
        />
      </body>
    </html>
  );
}
