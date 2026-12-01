import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Public_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { site } from "@/lib/config";
import { Nav } from "@/components/site/Nav";
import { Footer } from "@/components/site/Footer";
import { TopLoadingBar } from "@/components/site/TopLoadingBar";

/* Shelf Tape type. Bricolage Grotesque is the display face — it has the slightly
   compressed, shop-sign gait that Public Sans (body) deliberately does not.
   JetBrains Mono carries every price so two figures line up digit for digit.
   Inter is retired: it is the face that made this look like a template.

   The variable classes are mounted on <html>, not <body>. The theme's --font-sans
   is consumed by the preflight font rule on <html>, and a variable declared only
   on <body> is not visible there: mounted on the body, every font token resolved
   to nothing and the whole site silently rendered in Segoe UI while tsc, the tests
   and the build all stayed green. */
const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display-face",
  display: "swap",
});

const sans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-sans-body",
  display: "swap",
});

const jet = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono-jet",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: `${site.name} — ${site.tagline}`,
    template: `%s · ${site.name}`,
  },
  description: site.description,
  applicationName: site.name,
  keywords: [
    "price history India",
    "Amazon price tracker",
    "Flipkart price tracker",
    "is this a good deal",
    "price drop alert",
    "deal verification",
    "true landed price",
  ],
  openGraph: {
    type: "website",
    siteName: site.name,
    title: `${site.name} — ${site.tagline}`,
    description: site.description,
    url: site.url,
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: `${site.name} — ${site.tagline}`,
    description: site.description,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#07251C",
  width: "device-width",
  initialScale: 1,
};

const themeScript = `(function(){try{var t=localStorage.getItem('dealsense_theme')||'light';document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','light');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en-IN"
      data-theme="light"
      className={`${display.variable} ${sans.variable} ${jet.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">
        <TopLoadingBar />
        <Nav />
        <main className="relative">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
