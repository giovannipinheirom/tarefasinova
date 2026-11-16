"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { concluirUma, definirPendencia, pegarParaMim } from "./actions";

export type ItemDia = {
  id: string;
  assunto: string;
  empresa: string;
  cliente_id: string | null;
  venc: string | null;
  meta: string | null;
  pendencia: string | null;
  estado: string;
  depto: string;
  corDepto: string;
  multa: boolean;
};

const ddmm = (iso: string | null) => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "—");

export function LinhaTarefa({ t, hoje, modo = "minha", semEmpresa = false }: { t: ItemDia; hoje: string; modo?: "minha" | "livre"; semEmpresa?: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(t.pendencia ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [feita, setFeita] = useState(false);

  const executar = (fn: () => Promise<{ ok: boolean; mensagem?: string }>) =>
    iniciar(async () => {
      const r = await fn();
      if (!r.ok) setErro(r.mensagem ?? "Não foi possível.");
      else {
        setErro(null);
        router.refresh();
      }
    });

  const atrasada = !!t.venc && t.venc < hoje;
  const deHoje = t.venc === hoje;

  if (feita) return null;

  return (
    <li className={`group px-4 py-2.5 transition ${pendente ? "opacity-50" : "hover:bg-slate-50"}`}>
      <div className="flex items-center gap-3">
        {modo === "minha" ? (
          <button
            type="button"
            disabled={pendente || t.estado !== "aberta"}
            onClick={() =>
              executar(async () => {
                const r = await concluirUma(t.id);
                if (r.ok) setFeita(true);
                return r;
              })
            }
            title={t.estado === "aberta" ? "Concluir" : "Em revisão"}
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs transition ${
              t.estado === "aberta" ? "border-slate-300 text-transparent hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-600" : "border-violet-300 bg-violet-50 text-violet-600"
            }`}
          >
            {t.estado === "aberta" ? "✓" : "◐"}
          </button>
        ) : (
          <button
            type="button"
            disabled={pendente}
            onClick={() => executar(() => pegarParaMim([t.id]))}
            className="shrink-0 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
          >
            Pegar
          </button>
        )}

        <span className={`h-2 w-2 shrink-0 rounded-full ${t.corDepto}`} title={t.depto} aria-hidden />

        <Link href={`/tarefas/${t.id}`} className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-800 group-hover:text-indigo-700">{t.assunto}</span>
          <span className="block truncate text-xs text-slate-500">
            {semEmpresa ? t.depto : t.empresa}
            {t.estado === "concluida" && <span className="text-violet-700"> · em revisão</span>}
            {t.pendencia && <span className="text-amber-700"> · aguardando: {t.pendencia}</span>}
          </span>
        </Link>

        {t.multa && t.estado === "aberta" && <span className="hidden text-[10px] font-medium text-red-500 sm:inline">multa</span>}
        <span
          className={`w-14 shrink-0 text-right text-xs tabular-nums ${atrasada ? "font-semibold text-red-600" : deHoje ? "font-semibold text-amber-700" : "text-slate-500"}`}
          title={`Meta ${ddmm(t.meta)} · vence ${ddmm(t.venc)}`}
        >
          {ddmm(t.venc)}
        </span>

        {modo === "minha" && t.estado === "aberta" && (
          <button
            type="button"
            onClick={() => setEditando((v) => !v)}
            className="hidden shrink-0 rounded-md px-2 py-0.5 text-[11px] text-slate-500 hover:bg-amber-50 hover:text-amber-700 group-hover:block"
            title="Marcar pendência (ex.: aguardando extrato)"
          >
            {t.pendencia ? "Pendência ✎" : "+ Pendência"}
          </button>
        )}
        {t.cliente_id && (
          <Link href={`/empresas/${t.cliente_id}`} className="hidden shrink-0 text-[11px] text-slate-400 hover:text-indigo-600 group-hover:block">
            empresa ↗
          </Link>
        )}
      </div>

      {editando && (
        <form
          className="mt-2 flex gap-2 pl-9"
          onSubmit={(e) => {
            e.preventDefault();
            executar(async () => {
              const r = await definirPendencia(t.id, texto);
              if (r.ok) setEditando(false);
              return r;
            });
          }}
        >
          <input
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="O que está faltando? (vazio = resolvida)"
            className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
          />
          <button className="rounded-md bg-amber-500 px-3 py-1 text-xs font-medium text-white hover:bg-amber-600">Salvar</button>
        </form>
      )}
      {erro && (
        <p className="mt-1 pl-9 text-xs text-red-600">
          {erro}{" "}
          <Link href={`/tarefas/${t.id}`} className="underline">
            abrir tarefa
          </Link>
        </p>
      )}
    </li>
  );
}
