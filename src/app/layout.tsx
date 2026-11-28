import type { Metadata } from "next";
import { Figtree, Syne } from "next/font/google";
import { SideNav } from "@/components/SideNav";
import "./globals.css";

const syne = Syne({
  subsets: ["latin"],
  variable: "--font-syne",
  weight: ["600", "700", "800"],
});

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Grab Spend",
  description:
    "Personal Grab and bank spending tracker for Thailand (THB).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${syne.variable} ${figtree.variable}`}
        style={{ fontFamily: "var(--font-body)" }}
      >
        <div className="app-shell">
          <SideNav />
          <main className="app-main">{children}</main>
        </div>
      </body>
    </html>
  );
}
