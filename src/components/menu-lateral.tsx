"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icone } from "@/components/icones";

type Item = { href: string; rotulo: string; icone: string; admin?: boolean };
const GRUPOS: { titulo: string; itens: Item[] }[] = [
  {
    titulo: "Dia a dia",
    itens: [
      { href: "/meu-dia", rotulo: "Meu dia", icone: "dia" },
      { href: "/", rotulo: "Painel", icone: "painel" },
      { href: "/tarefas", rotulo: "Tarefas", icone: "tarefas" },
      { href: "/calendario", rotulo: "Calendário", icone: "calendario" },
    ],
  },
  {
    titulo: "Fechamento",
    itens: [
      { href: "/fechamento", rotulo: "Fechamento do mês", icone: "fechamento" },
      { href: "/relatorios", rotulo: "Relatórios", icone: "relatorios" },
    ],
  },
  {
    titulo: "Cadastros",
    itens: [
      { href: "/clientes", rotulo: "Clientes", icone: "clientes" },
      { href: "/carteiras", rotulo: "Carteiras", icone: "carteiras", admin: true },
      { href: "/obrigacoes", rotulo: "Obrigações", icone: "obrigacoes" },
      { href: "/equipe", rotulo: "Equipe", icone: "equipe" },
    ],
  },
  {
    titulo: "Configurações",
    itens: [
      { href: "/feriados", rotulo: "Feriados", icone: "feriados" },
      { href: "/configuracoes", rotulo: "Configurações", icone: "config", admin: true },
    ],
  },
];

export function MenuLateral({ admin }: { admin: boolean }) {
  const caminho = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col md:gap-4">
      {GRUPOS.map((g) => (
        <div key={g.titulo} className="flex gap-1 md:flex-col md:gap-0.5">
          <p className="hidden px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 md:block">{g.titulo}</p>
          {g.itens
            .filter((i) => admin || !i.admin)
            .map((i) => {
              const ativo = i.href === "/" ? caminho === "/" : caminho.startsWith(i.href);
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    ativo ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icone nome={i.icone} className={`h-4 w-4 ${ativo ? "text-indigo-600" : "text-slate-400"}`} />
                  {i.rotulo}
                </Link>
              );
            })}
        </div>
      ))}
    </nav>
  );
}
