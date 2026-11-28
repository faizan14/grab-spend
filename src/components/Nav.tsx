"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav() {
  const path = usePathname();
  const link = (href: string, label: string) => {
    const active = path === href;
    return (
      <Link
        href={href}
        className={`nav-link ${active ? "nav-link-active" : ""}`}
      >
        {label}
      </Link>
    );
  };

  return (
    <header className="topbar">
      <Link href="/" className="brand-mark">
        <span className="brand-dot" aria-hidden />
        Grab Spend
      </Link>
      <nav className="topnav">
        {link("/", "Dashboard")}
        {link("/settings", "Settings")}
      </nav>
    </header>
  );
}
