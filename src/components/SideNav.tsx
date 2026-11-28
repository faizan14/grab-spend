"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "Grab spends", match: (p: string) => p === "/" },
  {
    href: "/bank",
    label: "Bank transactions",
    match: (p: string) => p.startsWith("/bank"),
  },
  {
    href: "/settings",
    label: "Settings",
    match: (p: string) => p.startsWith("/settings"),
  },
] as const;

export function SideNav() {
  const path = usePathname();

  return (
    <aside className="side-nav" aria-label="Primary">
      <Link href="/" className="brand-mark side-brand">
        <span className="brand-dot" aria-hidden />
        Grab Spend
      </Link>
      <nav className="side-nav-list">
        {items.map((item) => {
          const active = item.match(path);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`side-link ${active ? "side-link-active" : ""}`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
