import type { CSSProperties, ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import "@fontsource-variable/geist";
import "@fontsource-variable/fraunces";
import "./globals.css";

const description =
  "A table game for friends sitting together. Phones hold the secrets, the conversation stays around the table.";

export const metadata: Metadata = {
  title: { default: "Paircast", template: "%s · Paircast" },
  description,
  applicationName: "Paircast",
  appleWebApp: { capable: true, title: "Paircast", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  robots: { index: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#d6c9f5",
};

const rootVars = {
  "--font-sans":
    "'Geist Variable', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  "--font-display":
    "'Fraunces Variable', ui-serif, Georgia, 'Times New Roman', serif",
  "--safe-top": "env(safe-area-inset-top, 0px)",
  "--safe-right": "env(safe-area-inset-right, 0px)",
  "--safe-bottom": "env(safe-area-inset-bottom, 0px)",
  "--safe-left": "env(safe-area-inset-left, 0px)",
} as CSSProperties;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" style={rootVars}>
      <body>{children}</body>
    </html>
  );
}
