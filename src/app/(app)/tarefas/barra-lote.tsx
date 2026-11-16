"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { concluirLote, dispensarLote, reabrirLote } from "../fechamento/actions";
import { alterarVencimento, atribuirTarefas, excluirTarefas } from "./lote-actions";

const SELETOR = 'input[type=checkbox][data-lote="tarefas"]';

/** Barra flutuante que age sobre as caixas marcadas da lista de tarefas. */
export function BarraLote({ usuarios, admin = false }: { usuarios: { id: string; nome: string }[]; admin?: boolean }) {
  const router = useRouter();
  const [ids, setIds] = useState<string[]>([]);
  const [pessoa, setPessoa] = useState("");
  const [justificativa, setJustificativa] = useState("Sem movimento");
  const [venc, setVenc] = useState("");
  const [dias, setDias] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  useEffect(() => {
    const ler = () => setIds([...document.querySelectorAll<HTMLInputElement>(SELETOR)].filter((c) => c.checked).map((c) => c.value));
    document.addEventListener("change", ler);
    ler();
    return () => document.removeEventListener("change", ler);
  }, []);

  const limpar = () => {
    document.querySelectorAll<HTMLInputElement>(`${SELETOR}, input[data-lote-todos="tarefas"]`).forEach((c) => (c.checked = false));
    setIds([]);
  };

  const executar = (fn: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, texto: r.mensagem });
      if (r.ok) {
        limpar();
        setVenc("");
        setDias("");
        router.refresh();
      }
    });

  if (!ids.length && !msg) return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xl">
        {ids.length ? (
          <>
            <span className="text-sm font-semibold text-slate-800">{ids.length} selecionada(s)</span>
            <button disabled={pendente} onClick={() => executar(() => concluirLote(ids))} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
              Concluir
            </button>
            <span className="flex items-center gap-1">
              <input value={justificativa} onChange={(e) => setJustificativa(e.target.value)} className="w-32 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" aria-label="Justificativa" />
              <button disabled={pendente} onClick={() => executar(() => dispensarLote(ids, justificativa))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Dispensar
              </button>
            </span>
            <span className="flex items-center gap-1">
              <select value={pessoa} onChange={(e) => setPessoa(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                <option value="">Atribuir a…</option>
                <option value="__sem">— sem responsável —</option>
                {usuarios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome}
                  </option>
                ))}
              </select>
              <button
                disabled={pendente || !pessoa}
                onClick={() => executar(() => atribuirTarefas(ids, pessoa === "__sem" ? null : pessoa))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Atribuir
              </button>
            </span>
            <span className="flex items-center gap-1" title="Defina uma data OU quantos dias mover (ex.: 5 ou -2)">
              <input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" aria-label="Novo vencimento" />
              <input
                type="number"
                value={dias}
                onChange={(e) => setDias(e.target.value)}
                placeholder="±dias"
                className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                aria-label="Mover dias"
              />
              <button
                disabled={pendente || (!venc && !Number(dias))}
                onClick={() => executar(() => alterarVencimento(ids, venc || null, venc ? null : Number(dias), "alteração em lote"))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Mudar vencimento
              </button>
            </span>
            <button disabled={pendente} onClick={() => executar(() => reabrirLote(ids))} className="text-sm text-slate-500 hover:underline">
              Reabrir
            </button>
            {admin && (
              <button
                disabled={pendente}
                onClick={() => {
                  if (confirm(`Excluir ${ids.length} tarefa(s)? Não dá para desfazer.`)) executar(() => excluirTarefas(ids));
                }}
                className="text-sm text-red-600 hover:underline"
              >
                Excluir
              </button>
            )}
            <button onClick={limpar} className="text-sm text-slate-400 hover:underline">
              Limpar
            </button>
            {pendente && <span className="text-xs text-slate-400">Aplicando…</span>}
          </>
        ) : (
          msg && (
            <>
              <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.texto}</span>
              <button onClick={() => setMsg(null)} className="text-xs text-slate-400 hover:underline">
                fechar
              </button>
            </>
          )
        )}
      </div>
    </div>
  );
}

/** Caixa do cabeçalho que marca/desmarca todas as tarefas da lista. */
export function MarcarTodasTarefas() {
  return (
    <input
      type="checkbox"
      data-lote-todos="tarefas"
      aria-label="Marcar todas"
      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
      onChange={(e) => {
        document.querySelectorAll<HTMLInputElement>(SELETOR).forEach((c) => (c.checked = e.target.checked));
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}
