"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icones";
import { buscarTudo, type ResultadoBusca } from "@/app/(app)/busca-actions";

const ROTULO = { empresa: "Empresa", tarefa: "Tarefa", obrigacao: "Obrigação" } as const;

export function BuscaGlobal() {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [termo, setTermo] = useState("");
  const [res, setRes] = useState<ResultadoBusca[]>([]);
  const [ativo, setAtivo] = useState(0);
  const [, iniciar] = useTransition();
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAberta(true);
      }
      if (e.key === "Escape") setAberta(false);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  useEffect(() => {
    if (aberta) setTimeout(() => campo.current?.focus(), 0);
  }, [aberta]);

  useEffect(() => {
    const t = setTimeout(() => {
      iniciar(async () => {
        setRes(termo.trim().length >= 2 ? await buscarTudo(termo) : []);
        setAtivo(0);
      });
    }, 200);
    return () => clearTimeout(t);
  }, [termo]);

  function ir(r: ResultadoBusca | undefined) {
    if (!r) return;
    setAberta(false);
    setTermo("");
    router.push(r.href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAberta(true)}
        className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-sm text-slate-400 transition hover:border-slate-300 hover:bg-white"
      >
        <Icone nome="busca" className="h-4 w-4" />
        <span className="flex-1">Buscar…</span>
        <kbd className="rounded border border-slate-200 bg-white px-1.5 text-[10px] font-medium text-slate-400">Ctrl K</kbd>
      </button>

      {aberta && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/30 px-4 pt-[12vh]" onClick={() => setAberta(false)}>
          <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-slate-100 px-4">
              <Icone nome="busca" className="h-5 w-5 text-slate-400" />
              <input
                ref={campo}
                value={termo}
                onChange={(e) => setTermo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setAtivo((a) => Math.min(a + 1, res.length - 1));
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setAtivo((a) => Math.max(a - 1, 0));
                  }
                  if (e.key === "Enter") ir(res[ativo]);
                }}
                placeholder="Empresa, CNPJ, tarefa ou obrigação…"
                className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400"
              />
              <kbd className="rounded border border-slate-200 px-1.5 text-[10px] text-slate-400">Esc</kbd>
            </div>
            <ul className="max-h-[50vh] overflow-y-auto py-2">
              {res.map((r, i) => (
                <li key={`${r.tipo}-${r.id}`}>
                  <button
                    type="button"
                    onMouseEnter={() => setAtivo(i)}
                    onClick={() => ir(r)}
                    className={`flex w-full items-center gap-3 px-4 py-2 text-left ${i === ativo ? "bg-indigo-50" : ""}`}
                  >
                    <span className="w-20 shrink-0 text-[11px] font-medium uppercase tracking-wide text-slate-400">{ROTULO[r.tipo]}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800">{r.titulo}</span>
                      {r.detalhe && <span className="block truncate text-xs text-slate-500">{r.detalhe}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {termo.trim().length >= 2 && !res.length && <li className="px-4 py-6 text-center text-sm text-slate-400">Nada encontrado.</li>}
              {termo.trim().length < 2 && <li className="px-4 py-6 text-center text-sm text-slate-400">Digite ao menos 2 letras.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
