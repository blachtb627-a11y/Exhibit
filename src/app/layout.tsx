import type { Metadata, Viewport } from "next";
import "./globals.css";

// Deliberately generic: the page title must never hint at today's case.
export const metadata: Metadata = {
  title: "Exhibit: a daily true crime case",
  description: "One real case a day. Four rounds against the clock. Work it out from the evidence.",
};

export const viewport: Viewport = {
  themeColor: "#1b1714",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
