"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITENS = [
  { href: "/", rotulo: "Painel" },
  { href: "/fechamento", rotulo: "Fechamento do mês" },
  { href: "/tarefas", rotulo: "Tarefas" },
  { href: "/calendario", rotulo: "Calendário" },
  { href: "/relatorios", rotulo: "Relatórios" },
  { href: "/clientes", rotulo: "Clientes" },
  { href: "/obrigacoes", rotulo: "Obrigações" },
  { href: "/equipe", rotulo: "Equipe" },
  { href: "/feriados", rotulo: "Feriados" },
  { href: "/configuracoes", rotulo: "Configurações" },
];

export function MenuLateral() {
  const caminho = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col">
      {ITENS.map((i) => {
        const ativo = i.href === "/" ? caminho === "/" : caminho.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
              ativo ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            {i.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
