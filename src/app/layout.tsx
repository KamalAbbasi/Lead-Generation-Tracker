import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// One clean, professional sans across the whole product (body + headings) —
// the neo-grotesque look used by most modern data dashboards. Headings get
// their "display" weight/tracking from CSS, not a second web font.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "East River · Leads Outreach",
  description:
    "Live lead-outreach analytics — Email + LinkedIn, straight from the source sheet.",
};

// Set the theme before paint to avoid a light/dark flash on load.
const themeInit = `(function(){try{var t=localStorage.getItem('er-theme');document.documentElement.setAttribute('data-theme',(t==='light'||t==='dark')?t:'dark');}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
