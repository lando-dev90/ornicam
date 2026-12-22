import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Ornicam", template: "%s | Ornicam" },
  description: "Vogels aan het voederhuisje",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nl">
      <body>
        <header>
          <Link href="/" className="logo">
            Ornicam
          </Link>
          <nav>
            <Link href="/">Clips</Link>
            <Link href="/species">Soorten</Link>
            <Link href="/status">Status</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
