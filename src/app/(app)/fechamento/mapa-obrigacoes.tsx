"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { criarBloco, dispensarLote, excluirBloco, moverParaBloco, reabrirLote, renomearBloco } from "./actions";

export type Celula = { id: string; estado: string; venc: string | null; assunto: string; pendencia: string | null };
export type LinhaMapa = { cliente_id: string; nome: string; regime: string | null; celulas: Record<string, Celula>; feitas: number; total: number };

/** Grupos de regime do filtro do mapa (os demais regimes caem em "Outros"). */
const GRUPOS_REGIME: [string, string][] = [
  ["SIMPLES", "Simples"],
  ["PRESUMIDO", "Presumido"],
  ["REAL", "Real"],
  ["MEI", "MEI"],
  ["outros", "Outros"],
  ["sem", "Sem regime"],
];
const grupoRegime = (r: string | null) => (!r ? "sem" : ["SIMPLES", "PRESUMIDO", "REAL", "MEI"].includes(r) ? r : "outros");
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

/** Bloco de colunas criado pela equipe (ex.: ISS): abre e recolhe ao tocar. */
export type BlocoMapa = { id: string; nome: string; obrigacoes: string[] };
const PREFIXO = "bloco:";
const ehBloco = (col: string) => col.startsWith(PREFIXO);
/** Só colunas de obrigação (não as de assunto avulso) podem entrar em blocos. */
const podeBloco = (col: string) => !ehBloco(col) && !col.startsWith("assunto:");

/** Resumo das células de um bloco para uma empresa. */
function resumoBloco(cels: Celula[], hoje: string, nome: string) {
  const abertas = cels.filter((c) => !FEITA.has(c.estado));
  if (!abertas.length) return { simbolo: "✓", cls: "bg-emerald-100 text-emerald-700", rotulo: `${nome}: tudo resolvido` };
  const n = String(abertas.length);
  if (abertas.some((c) => c.venc && c.venc < hoje)) return { simbolo: n, cls: "bg-red-100 text-red-700 font-bold", rotulo: `${nome}: ${n} em aberto (com atraso)` };
  if (abertas.some((c) => c.venc === hoje)) return { simbolo: n, cls: "bg-amber-100 text-amber-700", rotulo: `${nome}: ${n} em aberto (vence hoje)` };
  return { simbolo: n, cls: "bg-white text-slate-500 ring-1 ring-inset ring-slate-200", rotulo: `${nome}: ${n} em aberto` };
}

const LEGENDA = [
  ["!", "bg-red-100 text-red-700 font-bold", "Atrasada"],
  ["●", "bg-amber-100 text-amber-700", "Vence hoje"],
  ["○", "bg-white text-slate-400 ring-1 ring-inset ring-slate-200", "Em aberto"],
  ["◐", "bg-violet-100 text-violet-700", "Em revisão"],
  ["✓", "bg-emerald-100 text-emerald-700", "Finalizada"],
  ["–", "bg-slate-100 text-slate-400", "Dispensada"],
] as const;

export function MapaObrigacoes({
  colunas,
  linhas,
  hoje,
  deptoId,
  blocos: blocosIniciais,
}: {
  colunas: ColunaMapa[];
  linhas: LinhaMapa[];
  hoje: string;
  deptoId: string;
  blocos: BlocoMapa[];
}) {
  const router = useRouter();
  const caixa = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [soPendentes, setSoPendentes] = useState(false);
  const [regimes, setRegimes] = useState<Set<string>>(new Set()); // vazio = todos
  const [soColunasAbertas, setSoColunasAbertas] = useState(false);
  const [blocos, setBlocos] = useState<BlocoMapa[]>(blocosIniciais);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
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
    () =>
      linhas.filter(
        (l) =>
          l.nome.toLowerCase().includes(busca.toLowerCase()) &&
          (!soPendentes || l.feitas < l.total) &&
          (!regimes.size || regimes.has(grupoRegime(l.regime))),
      ),
    [linhas, busca, soPendentes, regimes],
  );

  // obrigação -> bloco (só as que aparecem nesta competência)
  const blocoDe = useMemo(() => {
    const m = new Map<string, string>();
    blocos.forEach((b) => b.obrigacoes.forEach((o) => m.set(o, b.id)));
    return m;
  }, [blocos]);
  const alternarBloco = (id: string) =>
    setAbertos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const colunasVisiveis = useMemo(() => {
    const passa = (c: ColunaMapa) => {
      if (!c.fixa && datas.size && !datas.has(c.venc ?? "")) return false;
      if (soColunasAbertas && !linhasVisiveis.some((l) => l.celulas[c.id] && !FEITA.has(l.celulas[c.id].estado))) return false;
      return true;
    };
    const membrosDe = (b: string) => colunas.filter((c) => blocoDe.get(c.id) === b && passa(c));
    const colunaDoBloco = (b: BlocoMapa, membros: ColunaMapa[]): ColunaMapa => {
      const vencs = membros
        .map((m) => m.venc)
        .filter((v): v is string => !!v)
        .sort();
      return {
        id: PREFIXO + b.id,
        nome: `${b.nome} — ${membros.length} obrigação(ões)`,
        curto: abertos.has(b.id) ? `${b.nome} ▾` : `${b.nome} ▸ (${membros.length})`,
        venc: vencs[0] ?? null,
        fixa: membros.some((m) => m.fixa),
      };
    };
    const saida: ColunaMapa[] = [];
    const postos = new Set<string>();
    for (const c of colunas) {
      const b = blocoDe.get(c.id);
      if (b) {
        if (postos.has(b)) continue;
        const membros = membrosDe(b);
        if (!membros.length) continue;
        postos.add(b);
        const bloco = blocos.find((x) => x.id === b)!;
        saida.push(colunaDoBloco(bloco, membros));
        if (abertos.has(b)) saida.push(...membros);
        continue;
      }
      if (passa(c)) saida.push(c);
    }
    // blocos sem colunas nesta competência ficam no fim, para receber colunas arrastadas
    blocos.filter((b) => !postos.has(b.id)).forEach((b) => saida.push(colunaDoBloco(b, [])));
    return saida;
  }, [colunas, datas, soColunasAbertas, linhasVisiveis, blocoDe, blocos, abertos]);

  /** Células reais de uma coluna (um bloco junta as de todas as suas obrigações). */
  const celulasDe = (l: LinhaMapa, col: string): Celula[] => {
    if (!ehBloco(col)) return l.celulas[col] ? [l.celulas[col]] : [];
    const b = blocos.find((x) => PREFIXO + x.id === col);
    return (b?.obrigacoes ?? []).map((o) => l.celulas[o]).filter((c): c is Celula => !!c);
  };
  const estadoPorId = useMemo(() => {
    const m = new Map<string, string>();
    linhas.forEach((l) => Object.values(l.celulas).forEach((c) => m.set(c.id, c.estado)));
    return m;
  }, [linhas]);

  const alternar = (ids: string[]) =>
    setSel((s) => {
      const n = new Set(s);
      const todosMarcados = ids.length > 0 && ids.every((i) => n.has(i));
      ids.forEach((i) => (todosMarcados ? n.delete(i) : n.add(i)));
      return n;
    });
  const abertasDaColuna = (col: string) =>
    linhasVisiveis
      .flatMap((l) => celulasDe(l, col))
      .filter((c) => !FEITA.has(c.estado))
      .map((c) => c.id);
  const abertasDaLinha = (l: LinhaMapa) => [
    ...new Set(
      colunasVisiveis
        .filter((c) => !(blocoDe.has(c.id) && abertos.has(blocoDe.get(c.id)!)))
        .flatMap((c) => celulasDe(l, c.id))
        .filter((c) => !FEITA.has(c.estado))
        .map((c) => c.id),
    ),
  ];

  const rolar = (dx: number) => caixa.current?.scrollBy({ left: dx, behavior: "smooth" });

  /** Põe (ou tira, com bloco nulo) uma obrigação de um bloco, com atualização na hora. */
  function colocarNoBloco(obrigacao: string, bloco: string | null) {
    if (!podeBloco(obrigacao)) return;
    setBlocos((bs) =>
      bs.map((b) => ({
        ...b,
        obrigacoes: b.id === bloco ? [...b.obrigacoes.filter((o) => o !== obrigacao), obrigacao] : b.obrigacoes.filter((o) => o !== obrigacao),
      })),
    );
    iniciar(async () => {
      const r = await moverParaBloco(deptoId, obrigacao, bloco);
      if (!r.ok) {
        setMsg({ ok: false, texto: r.mensagem });
        setBlocos(blocosIniciais);
      }
    });
  }
  function novoBloco() {
    const nome = window.prompt("Nome do novo bloco (ex.: ISS, Federais, Folha):")?.trim();
    if (!nome) return;
    iniciar(async () => {
      const r = await criarBloco(deptoId, nome);
      if (!r.ok || !r.id) return setMsg({ ok: false, texto: r.mensagem });
      setBlocos((bs) => [...bs, { id: r.id!, nome, obrigacoes: [] }]);
      setMsg({ ok: true, texto: `Bloco “${nome}” criado. Arraste o nome de uma obrigação para dentro dele.` });
    });
  }
  function renomear(b: BlocoMapa) {
    const nome = window.prompt("Novo nome do bloco:", b.nome)?.trim();
    if (!nome || nome === b.nome) return;
    setBlocos((bs) => bs.map((x) => (x.id === b.id ? { ...x, nome } : x)));
    iniciar(async () => {
      const r = await renomearBloco(b.id, nome);
      if (!r.ok) setMsg({ ok: false, texto: r.mensagem });
    });
  }
  function apagar(b: BlocoMapa) {
    if (!window.confirm(`Apagar o bloco “${b.nome}”? As obrigações voltam a aparecer soltas no mapa (nada é apagado).`)) return;
    setBlocos((bs) => bs.filter((x) => x.id !== b.id));
    iniciar(async () => {
      const r = await excluirBloco(b.id);
      if (!r.ok) setMsg({ ok: false, texto: r.mensagem });
    });
  }
  const soltarEm = (bloco: string | null) => (e: React.DragEvent) => {
    e.preventDefault();
    const col = e.dataTransfer.getData("text/coluna") || arrastando;
    setAlvo(null);
    setArrastando(null);
    if (col) colocarNoBloco(col, bloco);
  };
  const sobreAlvo = (id: string) => (e: React.DragEvent) => {
    if (!arrastando) return;
    e.preventDefault();
    setAlvo(id);
  };

  // No mapa não se conclui: a célula fica verde sozinha quando a tarefa é concluída.
  // Dá para dispensar e desfazer uma dispensa.
  const dispensadasSel = [...sel].filter((i) => estadoPorId.get(i) === "dispensada");
  const abertasSel = [...sel].filter((i) => !FEITA.has(estadoPorId.get(i) ?? ""));

  function executar(acao: "dispensar" | "reabrir") {
    const lista = acao === "dispensar" ? abertasSel : dispensadasSel;
    iniciar(async () => {
      const r = acao === "dispensar" ? await dispensarLote(lista, justificativa) : await reabrirLote(lista);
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

      {/* Filtro por regime tributário da empresa */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-slate-500">Regime:</span>
        <button type="button" onClick={() => setRegimes(new Set())} className={chip(regimes.size === 0)}>
          Todos <span className={regimes.size === 0 ? "text-indigo-100" : "text-slate-400"}>{linhas.length}</span>
        </button>
        {GRUPOS_REGIME.map(([k, r]) => {
          const n = linhas.filter((l) => grupoRegime(l.regime) === k).length;
          if (!n) return null;
          return (
            <button
              key={k}
              type="button"
              onClick={() =>
                setRegimes((s) => {
                  const x = new Set(s);
                  if (x.has(k)) x.delete(k);
                  else x.add(k);
                  return x;
                })
              }
              className={chip(regimes.has(k))}
            >
              {r} <span className={regimes.has(k) ? "text-indigo-100" : "text-slate-400"}>{n}</span>
            </button>
          );
        })}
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

      {/* Blocos: criar, renomear, apagar; soltar uma coluna aqui também a coloca no bloco */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-slate-500">Blocos:</span>
        {blocos.map((b) => (
          <span
            key={b.id}
            onDragOver={sobreAlvo(b.id)}
            onDragLeave={() => setAlvo((a) => (a === b.id ? null : a))}
            onDrop={soltarEm(b.id)}
            className={`flex items-center gap-1 rounded-full py-0.5 pl-3 pr-1 text-xs ring-1 ring-inset transition ${
              alvo === b.id ? "bg-sky-200 ring-sky-500" : "bg-sky-50 text-sky-800 ring-sky-200"
            }`}
          >
            <button type="button" onClick={() => alternarBloco(b.id)} className="font-medium" title="Abrir / recolher no mapa">
              {b.nome} <span className="text-sky-500">{b.obrigacoes.length}</span> {abertos.has(b.id) ? "▾" : "▸"}
            </button>
            <button type="button" onClick={() => renomear(b)} className="rounded-full px-1 text-sky-500 hover:bg-sky-100" title="Renomear">
              ✎
            </button>
            <button type="button" onClick={() => apagar(b)} className="rounded-full px-1 text-sky-500 hover:bg-sky-100 hover:text-red-600" title="Apagar bloco">
              ✕
            </button>
          </span>
        ))}
        <button type="button" onClick={novoBloco} className="rounded-full border border-dashed border-slate-300 px-3 py-0.5 text-xs text-slate-600 hover:bg-slate-50">
          + Novo bloco
        </button>
        {arrastando && (
          <span
            onDragOver={sobreAlvo("__fora")}
            onDragLeave={() => setAlvo((a) => (a === "__fora" ? null : a))}
            onDrop={soltarEm(null)}
            className={`rounded-full border border-dashed px-3 py-0.5 text-xs ${alvo === "__fora" ? "border-red-400 bg-red-50 text-red-700" : "border-slate-300 text-slate-500"}`}
          >
            Solte aqui para tirar do bloco
          </span>
        )}
      </div>

      <p className="mb-2 text-xs text-slate-400">
        Clique nas células para selecionar e dispensar; no nome da obrigação ou da empresa para pegar tudo que está em aberto.{" "}
        <b className="font-medium text-slate-500">Arraste o nome de uma obrigação</b> para um bloco (no cabeçalho ou nos botões acima). Toque no bloco
        para abrir ou recolher. A célula fica verde sozinha quando a tarefa é concluída.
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
                const blocoId = ehBloco(c.id) ? c.id.slice(PREFIXO.length) : null;
                const membro = !blocoId && blocoDe.has(c.id) && abertos.has(blocoDe.get(c.id)!);
                return (
                  <th
                    key={c.id}
                    onDragOver={blocoId ? sobreAlvo(blocoId) : undefined}
                    onDragLeave={blocoId ? () => setAlvo((a) => (a === blocoId ? null : a)) : undefined}
                    onDrop={blocoId ? soltarEm(blocoId) : undefined}
                    className={`sticky top-0 z-20 border-b border-slate-200 p-0.5 align-bottom ${
                      blocoId && alvo === blocoId ? "bg-sky-200" : membro ? "bg-sky-50" : c.fixa ? "bg-indigo-50" : "bg-slate-50"
                    } ${novaData ? "border-l-2 border-l-slate-300" : ""}`}
                  >
                    <button
                      type="button"
                      draggable={podeBloco(c.id)}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/coluna", c.id);
                        e.dataTransfer.effectAllowed = "move";
                        setArrastando(c.id);
                      }}
                      onDragEnd={() => {
                        setArrastando(null);
                        setAlvo(null);
                      }}
                      onClick={() => (blocoId ? alternarBloco(blocoId) : alternar(abertasDaColuna(c.id)))}
                      title={
                        blocoId
                          ? `${c.nome}\nClique para ${abertos.has(blocoId) ? "recolher" : "abrir"}. Solte aqui o nome de uma obrigação para incluí-la.`
                          : `${c.nome}${c.venc ? ` — vence ${ddmm(c.venc)}` : ""}\nClique para selecionar todas em aberto. Arraste para um bloco.`
                      }
                      className={`mx-auto flex w-8 flex-col items-center gap-1 rounded py-1 ${
                        blocoId ? "bg-sky-100 hover:bg-sky-200" : "cursor-grab hover:bg-indigo-100/60 active:cursor-grabbing"
                      }`}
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
                    const borda = `${novaData ? "border-l-2 border-l-slate-200" : ""} ${
                      blocoDe.has(c.id) && abertos.has(blocoDe.get(c.id)!) ? "bg-sky-50/50" : c.fixa ? "bg-indigo-50/40" : ""
                    }`;
                    if (ehBloco(c.id)) {
                      const bid = c.id.slice(PREFIXO.length);
                      const cels = celulasDe(l, c.id);
                      if (!cels.length) return <td key={c.id} className={`border-b border-slate-100 bg-sky-50/40 p-0.5 ${borda}`} />;
                      const r = resumoBloco(cels, hoje, blocos.find((b) => b.id === bid)?.nome ?? "Bloco");
                      const ids = cels.filter((x) => !FEITA.has(x.estado)).map((x) => x.id);
                      const marcada = ids.length > 0 && ids.every((x) => sel.has(x));
                      const lista = cels.map((x) => `• ${x.assunto}${FEITA.has(x.estado) ? " ✓" : ""}`).join("\n");
                      return (
                        <td key={c.id} className={`border-b border-slate-100 bg-sky-50/40 p-0.5 text-center ${borda}`}>
                          <button
                            type="button"
                            onClick={() => (abertos.has(bid) ? alternar(ids) : alternarBloco(bid))}
                            title={`${r.rotulo}\n${lista}\n${abertos.has(bid) ? "Clique para selecionar as em aberto" : "Clique para abrir o bloco"}`}
                            className={`mx-auto flex h-7 w-7 items-center justify-center rounded text-xs transition ${r.cls} ${
                              marcada ? "outline outline-2 outline-offset-1 outline-indigo-600" : "hover:brightness-95"
                            }`}
                          >
                            {r.simbolo}
                          </button>
                        </td>
                      );
                    }
                    const cel = l.celulas[c.id];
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
                <span className="flex items-center gap-1.5">
                  <input
                    value={justificativa}
                    onChange={(e) => setJustificativa(e.target.value)}
                    className="w-36 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    aria-label="Justificativa da dispensa"
                  />
                  <button
                    disabled={pendente || !abertasSel.length}
                    onClick={() => executar("dispensar")}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Dispensar {abertasSel.length || ""}
                  </button>
                </span>
                {dispensadasSel.length > 0 && (
                  <button disabled={pendente} onClick={() => executar("reabrir")} className="text-sm text-slate-500 hover:underline disabled:opacity-50">
                    Desfazer dispensa ({dispensadasSel.length})
                  </button>
                )}
                <span className="text-xs text-slate-400">Concluir é feito na própria tarefa; aqui fica verde sozinho.</span>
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
