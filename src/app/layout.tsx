import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.scss";
import { Sidebar } from "../components/Sidebar";
import { SkipLink } from "../components/SkipLink";
import { AuthProvider } from "../lib/auth";
import sr from "../translations/sr.json";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: sr.appName,
  description: sr.homeHeroDescription,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="sr" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body suppressHydrationWarning>
        <AuthProvider>
          <div className="app-shell">
            <SkipLink />
            <Sidebar />
            <div className="app-content" id="main-content" tabIndex={-1}>
              {children}
            </div>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
