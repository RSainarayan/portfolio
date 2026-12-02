import type { Metadata } from "next";
import { profile } from "@/data/profile";
import { SITE_URL } from "@/lib/site";
import { themeInitScript } from "@/lib/theme";
import "./globals.css";

const TITLE = `${profile.name} — ${profile.headline}`;
const DESCRIPTION = `${profile.name}: AI developer and full-stack software engineer building agentic AI, RAG and production web systems. ${profile.availability}.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  // Origin only: Next prepends basePath (/portfolio on Pages) to the file-based
  // OG image route itself, so a path here would double it (/portfolio/portfolio/...).
  metadataBase: new URL(new URL(SITE_URL).origin),
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: profile.name,
    type: "website",
    locale: "en_AU",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="bg-canvas font-sans text-ink antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-accent focus:px-4 focus:py-2 focus:text-canvas"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
