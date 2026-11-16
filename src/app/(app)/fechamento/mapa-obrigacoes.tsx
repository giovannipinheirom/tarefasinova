"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { concluirLote, dispensarLote, reabrirLote } from "./actions";

export type Celula = { id: string; estado: string; venc: string | null; assunto: string; pendencia: string | null };
export type LinhaMapa = { cliente_id: string; nome: string; celulas: Record<string, Celula>; feitas: number; total: number };
/** venc = data de vencimento mais comum da obrigação; fixa = sempre nas primeiras colunas. */
export type ColunaMapa = { id: string; nome: string; curto: string; venc: string | null; fixa: boolean };

const FEITA = new Set(["concluida", "finalizada", "dispensada"]);
const ddmm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");

function visual(c: Celula, hoje: string) {
  if (c.estado === "finalizada") return { simbolo: "✓", cls: "bg-emerald-100 text-emerald-700", rotulo: "Finalizada" };
  if (c.estado === "concluida") return { simbolo: "◐", cls: "bg-violet-100 text-violet-700", rotulo: "Em revisão" };
  if (c.estado === "dispensada") return { simbolo: "–", cls: "bg-slate-100 text-slate-400", rotulo: "Dispensada" };
  if (c.venc && c.venc < hoje) return { simbolo: "!", cls: "bg-red-100 text-red-700 font-bold", rotulo: "Atrasada" };
  if (c.venc === hoje) return { simbolo: "●", cls: "bg-amber-100 text-amber-700", rotulo: "Vence hoje" };
  return { simbolo: "○", cls: "bg-white text-slate-400 ring-1 ring-inset ring-slate-200", rotulo: "Em aberto" };
}

const LEGENDA = [
  ["!", "bg-red-100 text-red-700 font-bold", "Atrasada"],
  ["●", "bg-amber-100 text-amber-700", "Vence hoje"],
  ["○", "bg-white text-slate-400 ring-1 ring-inset ring-slate-200", "Em aberto"],
  ["◐", "bg-violet-100 text-violet-700", "Em revisão"],
  ["✓", "bg-emerald-100 text-emerald-700", "Finalizada"],
  ["–", "bg-slate-100 text-slate-400", "Dispensada"],
] as const;

export function MapaObrigacoes({ colunas, linhas, hoje }: { colunas: ColunaMapa[]; linhas: LinhaMapa[]; hoje: string }) {
  const router = useRouter();
  const caixa = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [soPendentes, setSoPendentes] = useState(false);
  const [soColunasAbertas, setSoColunasAbertas] = useState(false);
  const [datas, setDatas] = useState<Set<string>>(new Set()); // vencimentos escolhidos (vazio = todos)
  const [justificativa, setJustificativa] = useState("Sem movimento");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  // datas de vencimento disponíveis (das colunas não fixas), com quantas obrigações cada
  const opcoesData = useMemo(() => {
    const m = new Map<string, number>();
    colunas.filter((c) => !c.fixa).forEach((c) => m.set(c.venc ?? "", (m.get(c.venc ?? "") ?? 0) + 1));
    return [...m.entries()].sort((a, b) => (a[0] || "9").localeCompare(b[0] || "9"));
  }, [colunas]);

  const linhasVisiveis = useMemo(
    () => linhas.filter((l) => l.nome.toLowerCase().includes(busca.toLowerCase()) && (!soPendentes || l.feitas < l.total)),
    [linhas, busca, soPendentes],
  );

  const colunasVisiveis = useMemo(
    () =>
      colunas.filter((c) => {
        if (!c.fixa && datas.size && !datas.has(c.venc ?? "")) return false;
        if (soColunasAbertas && !linhasVisiveis.some((l) => l.celulas[c.id] && !FEITA.has(l.celulas[c.id].estado))) return false;
        return true;
      }),
    [colunas, datas, soColunasAbertas, linhasVisiveis],
  );

  const alternar = (ids: string[]) =>
    setSel((s) => {
      const n = new Set(s);
      const todosMarcados = ids.length > 0 && ids.every((i) => n.has(i));
      ids.forEach((i) => (todosMarcados ? n.delete(i) : n.add(i)));
      return n;
    });
  const abertasDaColuna = (col: string) =>
    linhasVisiveis.map((l) => l.celulas[col]).filter((c): c is Celula => !!c && !FEITA.has(c.estado)).map((c) => c.id);
  const abertasDaLinha = (l: LinhaMapa) =>
    colunasVisiveis.map((c) => l.celulas[c.id]).filter((c): c is Celula => !!c && !FEITA.has(c.estado)).map((c) => c.id);

  const rolar = (dx: number) => caixa.current?.scrollBy({ left: dx, behavior: "smooth" });

  function executar(acao: "concluir" | "dispensar" | "reabrir") {
    const lista = [...sel];
    iniciar(async () => {
      const r =
        acao === "concluir" ? await concluirLote(lista) : acao === "dispensar" ? await dispensarLote(lista, justificativa) : await reabrirLote(lista);
      setMsg({ ok: r.ok, texto: r.mensagem });
      if (r.ok) {
        setSel(new Set());
        router.refresh();
      }
    });
  }

  const chip = (ativo: boolean) =>
    `rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition ${
      ativo ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
    }`;

  return (
    <div className="pb-24">
      {/* Linha 1: busca e filtros */}
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar empresa…"
          className="w-60 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm outline-none focus:border-indigo-500"
        />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={soPendentes} onChange={(e) => setSoPendentes(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
          Só empresas com pendências
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={soColunasAbertas}
            onChange={(e) => setSoColunasAbertas(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          Esconder obrigações já resolvidas
        </label>
        <div className="ml-auto flex flex-wrap gap-2.5 text-xs text-slate-500">
          {LEGENDA.map(([s, c, r]) => (
            <span key={r} className="flex items-center gap-1">
              <span className={`flex h-5 w-5 items-center justify-center rounded ${c}`}>{s}</span>
              {r}
            </span>
          ))}
        </div>
      </div>

      {/* Linha 2: filtro por data de vencimento */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-slate-500">Vencimento:</span>
        <button type="button" onClick={() => setDatas(new Set())} className={chip(datas.size === 0)}>
          Todos
        </button>
        {opcoesData.map(([d, n]) => (
          <button
            key={d || "sem"}
            type="button"
            onClick={() =>
              setDatas((s) => {
                const x = new Set(s);
                if (x.has(d)) x.delete(d);
                else x.add(d);
                return x;
              })
            }
            className={chip(datas.has(d))}
            title={`${n} obrigação(ões) vencendo em ${ddmm(d || null)}`}
          >
            {d ? ddmm(d) : "sem data"} <span className={datas.has(d) ? "text-indigo-100" : "text-slate-400"}>{n}</span>
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1 text-xs text-slate-500">
          {colunasVisiveis.length} de {colunas.length} obrigações
          <button type="button" onClick={() => rolar(-480)} className="ml-2 rounded-md border border-slate-300 bg-white px-2 py-0.5 hover:bg-slate-50" aria-label="Rolar para a esquerda">
            ◀
          </button>
          <button type="button" onClick={() => rolar(480)} className="rounded-md border border-slate-300 bg-white px-2 py-0.5 hover:bg-slate-50" aria-label="Rolar para a direita">
            ▶
          </button>
        </span>
      </div>

      <p className="mb-2 text-xs text-slate-400">
        Clique nas células para selecionar; no nome da obrigação ou da empresa para pegar tudo que está em aberto. Role a roda do mouse sobre os
        nomes das obrigações para andar para os lados.
      </p>

      <div
        ref={caixa}
        className="max-h-[calc(100vh-18rem)] min-h-80 w-fit max-w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <table className="border-separate border-spacing-0 text-sm">
          <thead
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && caixa.current) caixa.current.scrollLeft += e.deltaY;
            }}
          >
            <tr>
              <th className="sticky left-0 top-0 z-30 min-w-60 border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left align-bottom text-xs font-semibold text-slate-600">
                Empresa ({linhasVisiveis.length})
              </th>
              {colunasVisiveis.map((c, i) => {
                const novaData = i > 0 && !c.fixa && (colunasVisiveis[i - 1].fixa || colunasVisiveis[i - 1].venc !== c.venc);
                return (
                  <th
                    key={c.id}
                    className={`sticky top-0 z-20 border-b border-slate-200 p-0.5 align-bottom ${c.fixa ? "bg-indigo-50" : "bg-slate-50"} ${
                      novaData ? "border-l-2 border-l-slate-300" : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => alternar(abertasDaColuna(c.id))}
                      title={`${c.nome}${c.venc ? ` — vence ${ddmm(c.venc)}` : ""}\nClique para selecionar todas em aberto`}
                      className="mx-auto flex w-8 flex-col items-center gap-1 rounded py-1 hover:bg-indigo-100/60"
                    >
                      <span className="flex h-32 items-end overflow-hidden">
                        <span
                          className={`block max-h-32 overflow-hidden text-ellipsis whitespace-nowrap text-[11px] font-semibold [writing-mode:vertical-rl] rotate-180 ${
                            c.fixa ? "text-indigo-700" : "text-slate-600"
                          }`}
                        >
                          {c.curto}
                        </span>
                      </span>
                      <span className={`text-[9px] font-medium tabular-nums ${c.venc && c.venc < hoje ? "text-red-600" : "text-slate-400"}`}>
                        {ddmm(c.venc)}
                      </span>
                    </button>
                  </th>
                );
              })}
              <th className="sticky top-0 z-20 border-b border-l border-slate-200 bg-slate-50 px-3 align-bottom text-xs font-semibold text-slate-600">%</th>
            </tr>
          </thead>
          <tbody>
            {linhasVisiveis.map((l) => {
              const pct = l.total ? Math.round((l.feitas / l.total) * 100) : 0;
              return (
                <tr key={l.cliente_id} className="group">
                  <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-1 group-hover:bg-slate-50">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => alternar(abertasDaLinha(l))}
                        className="min-w-0 max-w-60 flex-1 truncate text-left text-xs font-medium text-slate-700 hover:text-indigo-700"
                        title={`${l.nome} — selecionar todas em aberto`}
                      >
                        {l.nome}
                      </button>
                      <Link href={`/empresas/${l.cliente_id}`} className="text-[10px] text-slate-300 hover:text-indigo-600" title="Abrir empresa">
                        ↗
                      </Link>
                    </div>
                  </td>
                  {colunasVisiveis.map((c, i) => {
                    const novaData = i > 0 && !c.fixa && (colunasVisiveis[i - 1].fixa || colunasVisiveis[i - 1].venc !== c.venc);
                    const cel = l.celulas[c.id];
                    const borda = `${novaData ? "border-l-2 border-l-slate-200" : ""} ${c.fixa ? "bg-indigo-50/40" : ""}`;
                    if (!cel) return <td key={c.id} className={`border-b border-slate-100 p-0.5 ${borda}`} />;
                    const v = visual(cel, hoje);
                    const marcada = sel.has(cel.id);
                    return (
                      <td key={c.id} className={`border-b border-slate-100 p-0.5 text-center ${borda}`}>
                        <button
                          type="button"
                          onClick={() => alternar([cel.id])}
                          onDoubleClick={() => router.push(`/tarefas/${cel.id}`)}
                          title={`${c.nome}\n${v.rotulo}${cel.venc ? ` · vence ${ddmm(cel.venc)}` : ""}${cel.pendencia ? `\nPendência: ${cel.pendencia}` : ""}\n(duplo clique abre a tarefa)`}
                          className={`mx-auto flex h-7 w-7 items-center justify-center rounded text-xs transition ${v.cls} ${
                            marcada ? "outline outline-2 outline-offset-1 outline-indigo-600" : "hover:brightness-95"
                          } ${cel.pendencia && !FEITA.has(cel.estado) ? "underline decoration-amber-500 decoration-2" : ""}`}
                        >
                          {v.simbolo}
                        </button>
                      </td>
                    );
                  })}
                  <td className="border-b border-l border-slate-100 px-2">
                    <div className="flex items-center gap-1.5">
                      <div className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-8 text-right text-[11px] tabular-nums text-slate-500">{pct}%</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(sel.size > 0 || msg) && (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xl">
            {sel.size > 0 ? (
              <>
                <span className="text-sm font-semibold text-slate-800">{sel.size} selecionada(s)</span>
                <button
                  disabled={pendente}
                  onClick={() => executar("concluir")}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Concluir
                </button>
                <span className="flex items-center gap-1.5">
                  <input
                    value={justificativa}
                    onChange={(e) => setJustificativa(e.target.value)}
                    className="w-36 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    aria-label="Justificativa da dispensa"
                  />
                  <button
                    disabled={pendente}
                    onClick={() => executar("dispensar")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Dispensar
                  </button>
                </span>
                <button disabled={pendente} onClick={() => executar("reabrir")} className="text-sm text-slate-500 hover:underline disabled:opacity-50">
                  Reabrir
                </button>
                <button onClick={() => setSel(new Set())} className="text-sm text-slate-400 hover:underline">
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
      )}
    </div>
  );
}
