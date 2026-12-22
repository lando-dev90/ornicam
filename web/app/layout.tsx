import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ornicam",
  description: "Vogels aan het voederhuisje",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nl">
      <body>{children}</body>
    </html>
  );
}
