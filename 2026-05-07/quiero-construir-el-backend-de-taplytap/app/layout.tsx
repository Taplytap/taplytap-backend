import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TaplyTap",
  description: "Administra tus placas TaplyTap"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cal+Sans&family=Geist:wght@400;500;600;700&family=Poppins:wght@400;700&display=swap"
        />
      </head>
      <body className="font-sans">{children}</body>
    </html>
  );
}
