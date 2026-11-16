import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const fonte = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Tarefas Inova", template: "%s · Tarefas Inova" },
  description: "Obrigações, tarefas e clientes do escritório contábil",
};

/** Aplica o tema salvo (claro/escuro/sistema) antes de pintar a página, sem piscar. */
const SCRIPT_TEMA = `try{var t=localStorage.getItem("tema");if(t==="escuro"||(t!=="claro"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${fonte.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="min-h-full bg-slate-50 font-sans text-slate-900">{children}</body>
    </html>
  );
}
