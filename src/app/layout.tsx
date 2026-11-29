import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CRM de Inversiones",
  description: "Seguimiento de intereses de inversión — Jefatura de Unidad de Diplomacia Económica",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
