"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { atribuirCarteira } from "./actions";

export type EmpresaCarteira = { cliente_id: string; nome: string; regime: string | null; usuario_id: string | null; abertas: number; atrasadas: number };
export type Pessoa = { id: string; nome: string };

const SEM = "__sem__";

export function QuadroCarteiras({ departamentoId, pessoas, empresas }: { departamentoId: string; pessoas: Pessoa[]; empresas: EmpresaCarteira[] }) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [destino, setDestino] = useState("");
  const [sobre, setSobre] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  // atualização otimista: mostra a mudança na hora
  const [local, setLocal] = useState<Record<string, string | null>>({});

  const lista = useMemo(
    () => empresas.map((e) => ({ ...e, usuario_id: e.cliente_id in local ? local[e.cliente_id] : e.usuario_id })),
    [empresas, local],
  );
  const colunas = [{ id: SEM, nome: "Sem responsável" }, ...pessoas];
  const daColuna = (id: string) =>
    lista
      .filter((e) => (e.usuario_id ?? SEM) === id || (id === SEM && e.usuario_id && !pessoas.some((p) => p.id === e.usuario_id)))
      .filter((e) => e.nome.toLowerCase().includes(busca.toLowerCase()));

  function mover(ids: string[], para: string) {
    if (!ids.length) return;
    const usuario = para === SEM ? null : para;
    setLocal((l) => ({ ...l, ...Object.fromEntries(ids.map((i) => [i, usuario])) }));
    setSel(new Set());
    iniciar(async () => {
      const r = await atribuirCarteira(ids, departamentoId, usuario);
      setMsg({ ok: r.ok, texto: r.mensagem });
      if (!r.ok) setLocal({});
      router.refresh();
    });
  }

  const visiveis = colunas.flatMap((c) => daColuna(c.id).map((e) => e.cliente_id));
  const todasMarcadas = visiveis.length > 0 && visiveis.every((i) => sel.has(i));
  const marcarVarias = (ids: string[], marcar: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      ids.forEach((i) => (marcar ? n.add(i) : n.delete(i)));
      return n;
    });

  const alternar = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar empresa…"
          className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm outline-none focus:border-indigo-500"
        />
        <label className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={todasMarcadas}
            onChange={(e) => marcarVarias(visiveis, e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          Marcar todas{busca ? " da busca" : ""} ({visiveis.length})
        </label>
        <p className="text-xs text-slate-500">Arraste uma empresa para outra pessoa, ou marque várias e use “Mover para”.</p>
        {sel.size > 0 && (
          <div className="ml-auto flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5">
            <span className="text-sm font-medium text-indigo-800">{sel.size} marcada(s)</span>
            <select value={destino} onChange={(e) => setDestino(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
              <option value="">Mover para…</option>
              {colunas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
            <button
              disabled={!destino || pendente}
              onClick={() => mover([...sel], destino)}
              className="rounded-md bg-indigo-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            >
              Mover
            </button>
            <button onClick={() => setSel(new Set())} className="text-xs text-slate-500 hover:underline">
              limpar
            </button>
          </div>
        )}
      </div>

      {msg && (
        <p className={`mb-3 text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>
          {msg.texto} {pendente && "…"}
        </p>
      )}

      <div className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-4">
        {colunas.map((c) => {
          const emps = daColuna(c.id);
          const totalAbertas = emps.reduce((s, e) => s + e.abertas, 0);
          return (
            <section
              key={c.id}
              onDragOver={(e) => {
                e.preventDefault();
                setSobre(c.id);
              }}
              onDragLeave={() => setSobre((s) => (s === c.id ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                setSobre(null);
                const ids = (e.dataTransfer.getData("text/plain") || "").split(",").filter(Boolean);
                mover(ids, c.id);
              }}
              className={`flex w-64 shrink-0 flex-col rounded-2xl p-2 transition ${
                sobre === c.id ? "bg-indigo-100 ring-2 ring-indigo-400" : c.id === SEM ? "bg-amber-50/70" : "bg-slate-100/80"
              }`}
            >
              <header className="px-2 pb-2 pt-1">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={emps.length > 0 && emps.every((e) => sel.has(e.cliente_id))}
                    disabled={!emps.length}
                    onChange={(ev) => marcarVarias(emps.map((e) => e.cliente_id), ev.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                    aria-label={`Marcar todas de ${c.nome}`}
                    title="Marcar todas desta coluna"
                  />
                  <h2 className={`truncate text-sm font-semibold ${c.id === SEM ? "text-amber-800" : "text-slate-800"}`}>{c.nome}</h2>
                  <span className="ml-auto rounded-full bg-white px-2 text-xs font-medium tabular-nums text-slate-600">{emps.length}</span>
                </div>
                <p className="text-[11px] text-slate-500">{totalAbertas} tarefa(s) em aberto</p>
              </header>
              <div className="max-h-[66vh] min-h-24 space-y-1.5 overflow-y-auto px-0.5 pb-1">
                {emps.map((e) => {
                  const marcada = sel.has(e.cliente_id);
                  return (
                    <div
                      key={e.cliente_id}
                      draggable
                      onDragStart={(ev) => {
                        const ids = marcada ? [...sel] : [e.cliente_id];
                        ev.dataTransfer.setData("text/plain", ids.join(","));
                        ev.dataTransfer.effectAllowed = "move";
                      }}
                      className={`flex cursor-grab items-center gap-2 rounded-lg border bg-white px-2.5 py-1.5 text-xs shadow-sm active:cursor-grabbing ${
                        marcada ? "border-indigo-400 ring-1 ring-indigo-300" : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={marcada}
                        onChange={() => alternar(e.cliente_id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                        aria-label={`Marcar ${e.nome}`}
                      />
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-700" title={e.nome}>
                        {e.nome}
                      </span>
                      {e.atrasadas > 0 && <span className="shrink-0 rounded bg-red-50 px-1 text-[10px] font-semibold text-red-600">{e.atrasadas}!</span>}
                      <span className="shrink-0 tabular-nums text-slate-400">{e.abertas}</span>
                    </div>
                  );
                })}
                {!emps.length && <p className="px-2 py-6 text-center text-xs text-slate-400">Solte empresas aqui</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
