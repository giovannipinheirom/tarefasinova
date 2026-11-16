"use client";

import { useMemo, useState } from "react";

type Opcao = { id: string; nome: string; regime: string | null };

/** Lista pesquisável de empresas ainda não vinculadas, com caixas para marcar. */
export function VincularEmpresas({
  acao,
  opcoes,
  competenciaPadrao,
}: {
  acao: (form: FormData) => void | Promise<void>;
  opcoes: Opcao[];
  competenciaPadrao: string;
}) {
  const [busca, setBusca] = useState("");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [gerar, setGerar] = useState(true);
  const filtradas = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return b ? opcoes.filter((o) => o.nome.toLowerCase().includes(b) || (o.regime ?? "").toLowerCase().includes(b)) : opcoes;
  }, [busca, opcoes]);

  const alternar = (id: string) =>
    setMarcadas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <form action={acao} className="space-y-2">
      <input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder={`Buscar entre ${opcoes.length} empresa(s) não vinculadas…`}
        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
      />
      <div className="flex items-center justify-between text-xs text-slate-500">
        <button
          type="button"
          onClick={() => setMarcadas((s) => new Set([...s, ...filtradas.map((o) => o.id)]))}
          className="text-indigo-700 hover:underline"
        >
          marcar as {filtradas.length} da busca
        </button>
        {marcadas.size > 0 && (
          <button type="button" onClick={() => setMarcadas(new Set())} className="hover:underline">
            limpar ({marcadas.size})
          </button>
        )}
      </div>
      <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-sm">
        {filtradas.slice(0, 300).map((o) => (
          <li key={o.id}>
            <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 hover:bg-slate-50">
              <input type="checkbox" checked={marcadas.has(o.id)} onChange={() => alternar(o.id)} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
              <span className="flex-1 truncate">{o.nome}</span>
              <span className="text-xs text-slate-400">{o.regime ?? ""}</span>
            </label>
          </li>
        ))}
        {!filtradas.length && <li className="px-2 py-3 text-center text-slate-400">Nenhuma empresa.</li>}
      </ul>
      {[...marcadas].map((id) => (
        <input key={id} type="hidden" name="clientes" value={id} />
      ))}
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={gerar} onChange={(e) => setGerar(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
        Gerar já as tarefas da competência
        {gerar && (
          <input type="month" name="competencia" defaultValue={competenciaPadrao} className="rounded-md border border-slate-300 px-2 py-0.5 text-xs" />
        )}
      </label>
      <button
        disabled={!marcadas.size}
        className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        Vincular {marcadas.size || ""} empresa(s)
      </button>
    </form>
  );
}
