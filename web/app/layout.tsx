import type { Metadata } from "next";
import localFont from "next/font/local";
import { SiteFooter } from "./ui/site-footer";
import "./globals.css";

const display = localFont({
  src: "./fonts/londrina-solid-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-londrina",
});

const body = localFont({
  src: [
    { path: "./fonts/alegreya-sans-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/alegreya-sans-latin-500-normal.woff2", weight: "500" },
    { path: "./fonts/alegreya-sans-latin-700-normal.woff2", weight: "700" },
    { path: "./fonts/alegreya-sans-latin-800-normal.woff2", weight: "800" },
  ],
  variable: "--font-alegreya-sans",
});

const latin = localFont({
  src: "./fonts/alegreya-latin-500-italic.woff2",
  weight: "500",
  style: "italic",
  variable: "--font-alegreya",
});

export const metadata: Metadata = {
  title: { default: "Ornicam", template: "%s | Ornicam" },
  description: "Vogels aan het voederhuisje",
  // The camera also films the garden and a neighbouring house.
  robots: { index: false, follow: false, noimageindex: true },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nl" className={`${display.variable} ${body.variable} ${latin.variable}`}>
      <body>
        {/* Without JavaScript, content that arrives after the first part stays hidden at the
            end of the page. Show it there, laid out like <main>. */}
        <noscript>
          <style>{`
            .waiting { display: none }
            [hidden][id^="S:"] {
              display: flex !important; flex-direction: column; gap: 30px;
              max-width: calc(1160px + 2 * var(--side)); margin: -60px auto 72px;
              padding: 0 var(--side); width: 100%;
            }
            .site-footer { order: 1 }
          `}</style>
        </noscript>
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
