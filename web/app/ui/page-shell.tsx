import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

const ICONS = {
  visits:
    "M3 17 C7 15 15 19 21 16 M8 16 C6 12 8 8 12 8 C15 8 16 10 16 12 L18.5 12.5 L16 13.5 C16 15 14 16.8 12 16.8",
  species:
    "M12 3 C15.5 3 18.5 9.5 18.5 14 C18.5 18.4 15.6 21 12 21 C8.4 21 5.5 18.4 5.5 14 C5.5 9.5 8.5 3 12 3 Z M10 11 h.01 M14 13 h.01 M11 16.5 h.01",
  statistics: "M4 20 V13 M9.5 20 V7 M15 20 V10 M20.5 20 V4",
  shed: "M3 11 L12 4 L21 11 M5 10 V20 H19 V10 M9.5 20 V13.5 H14.5 V20",
};

type Section = keyof typeof ICONS;

const MENU: { section: Section; href: string; label: string; short?: string }[] = [
  { section: "visits", href: "/", label: "Bezoeken" },
  { section: "species", href: "/species", label: "Soorten" },
  { section: "statistics", href: "/statistics", label: "Statistieken", short: "Cijfers" },
  { section: "shed", href: "/status", label: "Schuurtje" },
];

type Props = {
  active?: Section;
  tall?: boolean; // room for the branch on the landscape
  back?: { href: string; label: string }; // takes the place of the logo on mobile
  children: ReactNode;
};

/** Header with the menu, the landscape behind it and the content of a page. */
export function PageShell({ active, tall, back, children }: Props) {
  return (
    <>
      <div className={tall ? "landscape tall" : "landscape"} aria-hidden="true" />
      <header className={back ? "site-header has-back" : "site-header"}>
        <Link href="/" className="logo">
          <Image src="/icons/logo.svg" alt="" width={44} height={40} />
          Ornicam
        </Link>
        <nav className="menu" aria-label="Hoofdmenu">
          {MENU.map(({ section, href, label, short }) => (
            <Link
              key={section}
              href={href}
              className={section}
              aria-current={section === active ? "page" : undefined}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={ICONS[section]} />
              </svg>
              {short ? (
                <>
                  <span className="wide-only">{label}</span>
                  <span className="narrow-only">{short}</span>
                </>
              ) : (
                label
              )}
            </Link>
          ))}
        </nav>
      </header>
      <main>
        {back && (
          <Link href={back.href} className="back">
            {back.label}
          </Link>
        )}
        {children}
      </main>
    </>
  );
}
