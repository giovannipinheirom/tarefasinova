import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const fonte = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Rotina do Escritório", template: "%s · Rotina do Escritório" },
  description: "Obrigações, tarefas e clientes do escritório contábil",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${fonte.variable} h-full antialiased`}>
      <body className="min-h-full bg-slate-50 font-sans text-slate-900">{children}</body>
    </html>
  );
}
