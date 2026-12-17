import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Inter } from "next/font/google";
import { Providers } from "@/providers";
import { AuthProvider } from "@/components/auth/AuthProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "EntryFlow Admin",
    template: "%s | EntryFlow Admin",
  },
  description:
    "Premium Hospitality & Event Management Dashboard — manage guests, check-ins, venues and events with ease.",
  keywords: ["hospitality", "event management", "admin dashboard", "check-in", "guest management"],
  authors: [{ name: "EntryFlow Corp" }],
  creator: "EntryFlow Corp",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8FAFC" },
    { media: "(prefers-color-scheme: dark)",  color: "#020617" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // This response's script nonce (middleware.ts → lib/csp.ts). Reading the request headers also
  // renders every page per request, which a nonce needs: a page built once would carry a stale
  // nonce, and its scripts would be refused.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning className={inter.variable}>
      <body className="font-sans antialiased">
        <Providers nonce={nonce}>
          <AuthProvider>
            {children}
          </AuthProvider>
        </Providers>
      </body>
    </html>
  );
}
