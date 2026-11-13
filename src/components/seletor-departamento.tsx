"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { escolherDepartamento } from "@/app/(app)/departamento-actions";

export function SeletorDepartamento({
  lista,
  atual,
  admin,
}: {
  lista: { id: string; nome: string }[];
  atual: string | null;
  admin: boolean;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  if (!lista.length) return null;
  return (
    <label className="block px-1">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Departamento</span>
      <select
        value={atual ?? ""}
        disabled={pendente}
        onChange={(e) =>
          iniciar(async () => {
            await escolherDepartamento(e.target.value || null);
            router.refresh();
          })
        }
        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800 disabled:opacity-60"
      >
        <option value="">{admin ? "Todos os departamentos" : lista.length > 1 ? "Todos os meus" : lista[0].nome}</option>
        {(admin || lista.length > 1) && lista.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
      </select>
    </label>
  );
}
