
import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./scholarflow-refresh.css";
import { AuthProvider } from "@/components/AuthProvider";
export const metadata: Metadata = {
  title: "ScholarFlow AI | Research Intelligence",
  description:
    "Autonomous academic research discovery, analysis and intelligence powered by Gemini and LangGraph.",
  applicationName: "ScholarFlow AI",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#080d19",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
