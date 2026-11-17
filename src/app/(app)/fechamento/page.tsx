import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { departamentoAtivo } from "@/lib/departamento";
import { Aviso, Botao, Vazio } from "@/components/ui";
import { hojeISO, um } from "@/lib/formato";
import { FEITA, mesISO, tarefasDaCompetencia, type TarefaFechamento } from "@/lib/fechamento";
import { gerarTarefas } from "../tarefas/actions";
import { MapaObrigacoes, type ColunaMapa, type LinhaMapa } from "./mapa-obrigacoes";

export const metadata = { title: "Fechamento do mês" };

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ABAS = [
  ["geral", "Visão geral"],
  ["mapa", "Mapa de obrigações"],
  ["kanban", "Kanban de empresas"],
] as const;

type Etapa = "nao_iniciado" | "aguardando" | "execucao" | "revisao" | "fechado";
const ETAPAS: { chave: Etapa; titulo: string; ajuda: string; cor: string }[] = [
  { chave: "nao_iniciado", titulo: "Não iniciado", ajuda: "nada feito ainda", cor: "bg-slate-400" },
  { chave: "aguardando", titulo: "Aguardando cliente", ajuda: "pendência ou pedido de documentos aberto", cor: "bg-amber-400" },
  { chave: "execucao", titulo: "Em execução", ajuda: "parte já feita", cor: "bg-sky-500" },
  { chave: "revisao", titulo: "Em revisão", ajuda: "tudo feito, falta revisar", cor: "bg-violet-500" },
  { chave: "fechado", titulo: "Fechado", ajuda: "100% resolvido", cor: "bg-emerald-500" },
];

function pct(a: number, b: number) {
  return b ? Math.round((a / b) * 100) : 0;
}

function Barra({ valor, cor = "bg-indigo-500", altura = "h-2.5" }: { valor: number; cor?: string; altura?: string }) {
  return (
    <div className={`${altura} w-full overflow-hidden rounded-full bg-slate-100`}>
      <div className={`h-full rounded-full ${cor} transition-all`} style={{ width: `${Math.min(100, valor)}%` }} />
    </div>
  );
}

const nomeCliente = (t: TarefaFechamento) => {
  const c = um(t.clientes);
  return c?.apelido || c?.razao_social || "—";
};

export default async function FechamentoPage({ searchParams }: PageProps<"/fechamento">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const dep = await departamentoAtivo();
  const hoje = hojeISO();
  const mesPadrao = mesISO(hoje.slice(0, 7), -1); // fechamento = competência do mês anterior
  const mes = typeof sp.comp === "string" && /^\d{4}-\d{2}$/.test(sp.comp) ? sp.comp : mesPadrao;
  const competencia = `${mes}-01`;
  const aba = typeof sp.aba === "string" && ABAS.some(([k]) => k === sp.aba) ? sp.aba : "geral";
  // departamento: o do parâmetro (se permitido), senão o do menu, senão o primeiro
  const deptoId =
    (typeof sp.depto === "string" && dep.lista.some((d) => d.id === sp.depto) ? sp.depto : null) ?? dep.id ?? null;
  const [ano, m] = mes.split("-").map(Number);
  const tituloMes = `${MESES[m - 1]} de ${ano}`;
  const url = (o: Record<string, string | null | undefined>) => {
    const p = new URLSearchParams();
    const v = { comp: mes, aba, depto: deptoId, ...o };
    Object.entries(v).forEach(([k, x]) => x && p.set(k, x));
    return `/fechamento?${p.toString()}`;
  };

  const supabase = await createClient();

  return (
    <>
      {/* Cabeçalho */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Fechamento do mês</p>
          <h1 className="text-xl font-semibold capitalize text-slate-900">Competência {tituloMes}</h1>
        </div>
        <div className="flex items-center gap-1">
          <Link href={url({ comp: mesISO(mes, -1) })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">←</Link>
          <Link href={url({ comp: mesPadrao })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">Mês a fechar</Link>
          <Link href={url({ comp: mesISO(mes, 1) })} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">→</Link>
        </div>
      </div>

      {/* Abas */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm">
          {ABAS.map(([k, r]) => (
            <Link
              key={k}
              href={url({ aba: k })}
              className={`rounded-lg px-4 py-1.5 font-medium transition ${aba === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
            >
              {r}
            </Link>
          ))}
        </div>
        {aba !== "geral" && dep.lista.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {dep.lista.map((d) => (
              <Link
                key={d.id}
                href={url({ depto: d.id })}
                className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${
                  d.id === deptoId ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {d.nome}
              </Link>
            ))}
          </div>
        )}
      </div>

      {aba === "geral" && <VisaoGeral supabase={supabase} competencia={competencia} deptoId={deptoId} url={url} />}

      {aba !== "geral" && !deptoId && <Vazio>Escolha um departamento acima para ver o {aba === "mapa" ? "mapa" : "kanban"}.</Vazio>}

      {aba === "mapa" && deptoId && (
        <AbaMapa
          supabase={supabase}
          competencia={competencia}
          deptoId={deptoId}
          deptoNome={dep.lista.find((d) => d.id === deptoId)?.nome ?? ""}
          hoje={hoje}
        />
      )}

      {aba === "kanban" && deptoId && <AbaKanban supabase={supabase} competencia={competencia} deptoId={deptoId} hoje={hoje} />}

      {eu.admin && aba === "geral" && (
        <form action={gerarTarefas} className="mt-8 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-slate-300 p-4 text-sm">
          <input type="hidden" name="competencia" value={mesISO(mes, 1)} />
          <span className="text-slate-600">
            Mês fechado? Gere as tarefas da competência <strong>{mesISO(mes, 1).split("-").reverse().join("/")}</strong>.
          </span>
          <Botao variante="secundario">Gerar próxima competência</Botao>
          <span className="text-xs text-slate-400">(todos os departamentos; não duplica o que já existe)</span>
        </form>
      )}
    </>
  );
}

/* ---------------- Visão geral: barras por departamento e por pessoa ---------------- */
async function VisaoGeral({
  supabase,
  competencia,
  deptoId,
  url,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  competencia: string;
  deptoId: string | null;
  url: (o: Record<string, string | null | undefined>) => string;
}) {
  const dep = await departamentoAtivo();
  const [{ data: deps, error }, { data: pessoas }] = await Promise.all([
    supabase.rpc("fechamento_departamentos", { p_competencia: competencia }),
    supabase.rpc("fechamento_pessoas", { p_competencia: competencia, p_departamento: deptoId }),
  ]);
  type D = { departamento_id: string; nome: string; total: number; feitas: number; revisao: number; atrasadas: number; total_anterior: number; feitas_anterior_mesmo_dia: number };
  type P = { usuario_id: string | null; nome: string; total: number; feitas: number; atrasadas: number };
  const lista = ((deps ?? []) as D[]).filter((d) => dep.todos || dep.ids.includes(d.departamento_id));
  const tot = lista.reduce((a, d) => ({ total: a.total + +d.total, feitas: a.feitas + +d.feitas }), { total: 0, feitas: 0 });

  if (error) return <Aviso erro={error.message} />;
  if (!lista.length) return <Vazio>Nenhuma tarefa nesta competência. Gere as tarefas do mês em Tarefas.</Vazio>;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Concluído por departamento</h2>
            <p className="text-xs text-slate-500">Concluídas, em revisão e dispensadas contam como resolvidas.</p>
          </div>
          <div className="text-right">
            <p className="text-3xl font-semibold tabular-nums text-slate-900">{pct(tot.feitas, tot.total)}%</p>
            <p className="text-xs text-slate-500">{tot.feitas} de {tot.total} no escritório</p>
          </div>
        </div>
        <ul className="space-y-4">
          {lista.map((d) => {
            const p = pct(+d.feitas, +d.total);
            const pAnt = pct(+d.feitas_anterior_mesmo_dia, +d.total_anterior);
            const diff = p - pAnt;
            return (
              <li key={d.departamento_id}>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={url({ aba: "mapa", depto: d.departamento_id })} className="text-sm font-medium text-slate-800 hover:text-indigo-700">
                    {d.nome}
                  </Link>
                  <div className="flex items-baseline gap-3 text-xs text-slate-500">
                    {+d.atrasadas > 0 && <span className="font-medium text-red-600">{d.atrasadas} atrasada(s)</span>}
                    {+d.revisao > 0 && <span className="text-violet-600">{d.revisao} em revisão</span>}
                    <span className="tabular-nums">{d.feitas}/{d.total}</span>
                    <span className="w-10 text-right text-sm font-semibold tabular-nums text-slate-900">{p}%</span>
                  </div>
                </div>
                <Barra valor={p} cor={p >= 100 ? "bg-emerald-500" : +d.atrasadas > 0 ? "bg-amber-500" : "bg-indigo-500"} />
                {+d.total_anterior > 0 && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Ritmo: no mesmo dia do mês passado estava em {pAnt}%{" "}
                    <span className={diff >= 0 ? "text-emerald-600" : "text-red-600"}>
                      ({diff >= 0 ? "+" : ""}
                      {diff} p.p.)
                    </span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-1 text-sm font-semibold text-slate-800">
          Por pessoa{deptoId ? ` — ${dep.lista.find((d) => d.id === deptoId)?.nome ?? ""}` : " — todos os departamentos"}
        </h2>
        <p className="mb-4 text-xs text-slate-500">Tarefas da competência pelo responsável atual.</p>
        {(pessoas ?? []).length ? (
          <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            {((pessoas ?? []) as P[]).map((p) => {
              const v = pct(+p.feitas, +p.total);
              return (
                <li key={p.usuario_id ?? "sem"}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                    <span className={p.usuario_id ? "font-medium text-slate-700" : "italic text-slate-400"}>{p.nome}</span>
                    <span className="text-xs text-slate-500">
                      {+p.atrasadas > 0 && <span className="mr-2 font-medium text-red-600">{p.atrasadas} atras.</span>}
                      <span className="tabular-nums">{p.feitas}/{p.total}</span>
                      <span className="ml-2 inline-block w-9 text-right font-semibold tabular-nums text-slate-800">{v}%</span>
                    </span>
                  </div>
                  <Barra valor={v} altura="h-1.5" cor={v >= 100 ? "bg-emerald-500" : "bg-indigo-400"} />
                </li>
              );
            })}
          </ul>
        ) : (
          <Vazio>Sem tarefas para mostrar.</Vazio>
        )}
      </section>
    </div>
  );
}

/* ---------------- Mapa empresa × obrigação ---------------- */
/** Obrigações que ficam sempre nas primeiras colunas do mapa, por departamento. */
const FIXAS: Record<string, string[]> = { fiscal: ["notas recebidas", "giss online"] };

async function AbaMapa({
  supabase,
  competencia,
  deptoId,
  deptoNome,
  hoje,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  competencia: string;
  deptoId: string;
  deptoNome: string;
  hoje: string;
}) {
  let tarefas: TarefaFechamento[];
  try {
    tarefas = await tarefasDaCompetencia(supabase, competencia, deptoId);
  } catch (e) {
    return <Aviso erro={e instanceof Error ? e.message : "Erro ao carregar"} />;
  }
  if (!tarefas.length) return <Vazio>Nenhuma tarefa deste departamento nesta competência.</Vazio>;

  const colunasMap = new Map<string, ColunaMapa & { n: number; vencs: Record<string, number> }>();
  const linhasMap = new Map<string, LinhaMapa>();
  for (const t of tarefas) {
    if (!t.cliente_id) continue;
    const col = t.obrigacao_id ?? `assunto:${t.assunto}`;
    const o = um(t.obrigacoes);
    const nome = o?.nome ?? t.assunto;
    const c = colunasMap.get(col) ?? { id: col, nome, curto: nome.replace(/\s+/g, " ").slice(0, 30), venc: null, fixa: false, n: 0, vencs: {} };
    c.n++;
    if (t.data_vencimento) c.vencs[t.data_vencimento] = (c.vencs[t.data_vencimento] ?? 0) + 1;
    colunasMap.set(col, c);
    const l = linhasMap.get(t.cliente_id) ?? { cliente_id: t.cliente_id, nome: nomeCliente(t), regime: um(t.clientes)?.regime_tributario ?? null, celulas: {}, feitas: 0, total: 0 };
    // se houver duas tarefas da mesma obrigação (cotas), mostra a mais urgente em aberto
    const atual = l.celulas[col];
    if (!atual || (FEITA.has(atual.estado) && !FEITA.has(t.estado))) {
      l.celulas[col] = { id: t.id, estado: t.estado, venc: t.data_vencimento, assunto: t.assunto, pendencia: t.pendencia };
    }
    l.total++;
    if (FEITA.has(t.estado)) l.feitas++;
    linhasMap.set(t.cliente_id, l);
  }
  // vencimento da coluna = data mais comum entre as tarefas dela; fixas do departamento vêm primeiro
  const fixas = FIXAS[deptoNome.toLowerCase().replace(/\s*\(.*\)$/, "")] ?? [];
  for (const c of colunasMap.values()) {
    c.venc = Object.entries(c.vencs).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    c.fixa = fixas.includes(c.nome.toLowerCase());
  }
  const pos = (c: ColunaMapa) => (c.fixa ? fixas.indexOf(c.nome.toLowerCase()) : 99);
  const colunas = [...colunasMap.values()].sort(
    (a, b) => pos(a) - pos(b) || (a.venc ?? "9").localeCompare(b.venc ?? "9") || b.n - a.n || a.nome.localeCompare(b.nome),
  );
  const linhas = [...linhasMap.values()].sort((a, b) => a.feitas / a.total - b.feitas / b.total || a.nome.localeCompare(b.nome));

  const { data: blocos } = await supabase.from("mapa_blocos").select("id, nome, obrigacoes").eq("departamento_id", deptoId).order("ordem");

  return (
    <MapaObrigacoes
      colunas={colunas.map(({ id, nome, curto, venc, fixa }) => ({ id, nome, curto, venc, fixa }))}
      linhas={linhas}
      hoje={hoje}
      deptoId={deptoId}
      blocos={(blocos ?? []).map((b) => ({ id: b.id, nome: b.nome, obrigacoes: (b.obrigacoes ?? []) as string[] }))}
    />
  );
}

/* ---------------- Kanban automático de empresas ---------------- */
async function AbaKanban({ supabase, competencia, deptoId, hoje }: { supabase: Awaited<ReturnType<typeof createClient>>; competencia: string; deptoId: string; hoje: string }) {
  let tarefas: TarefaFechamento[];
  try {
    tarefas = await tarefasDaCompetencia(supabase, competencia, deptoId);
  } catch (e) {
    return <Aviso erro={e instanceof Error ? e.message : "Erro ao carregar"} />;
  }
  if (!tarefas.length) return <Vazio>Nenhuma tarefa deste departamento nesta competência.</Vazio>;

  const clientes = [...new Set(tarefas.map((t) => t.cliente_id).filter((x): x is string => !!x))];
  const pedidosAbertos = new Set<string>();
  for (let i = 0; i < clientes.length; i += 200) {
    const { data } = await supabase.from("portal_links").select("cliente_id").eq("status", "aberto").in("cliente_id", clientes.slice(i, i + 200));
    (data ?? []).forEach((p) => pedidosAbertos.add(p.cliente_id));
  }

  type Card = { id: string; nome: string; total: number; feitas: number; revisao: number; atrasadas: number; pendencia: string | null; faltam: { assunto: string; venc: string | null }[] };
  const porCliente = new Map<string, Card>();
  for (const t of tarefas) {
    if (!t.cliente_id) continue;
    const c = porCliente.get(t.cliente_id) ?? { id: t.cliente_id, nome: nomeCliente(t), total: 0, feitas: 0, revisao: 0, atrasadas: 0, pendencia: null, faltam: [] };
    c.total++;
    if (FEITA.has(t.estado)) c.feitas++;
    if (t.estado === "concluida") c.revisao++;
    if (t.estado === "aberta") {
      c.faltam.push({ assunto: um(t.obrigacoes)?.sigla || um(t.obrigacoes)?.nome || t.assunto, venc: t.data_vencimento });
      if (t.data_vencimento && t.data_vencimento < hoje) c.atrasadas++;
      if (t.pendencia) c.pendencia = t.pendencia;
    }
    porCliente.set(t.cliente_id, c);
  }

  const colunas: Record<Etapa, Card[]> = { nao_iniciado: [], aguardando: [], execucao: [], revisao: [], fechado: [] };
  for (const c of porCliente.values()) {
    c.faltam.sort((a, b) => (a.venc ?? "9").localeCompare(b.venc ?? "9"));
    const abertas = c.total - c.feitas;
    let etapa: Etapa;
    if (abertas === 0) etapa = c.revisao > 0 ? "revisao" : "fechado";
    else if (c.pendencia || pedidosAbertos.has(c.id)) etapa = "aguardando";
    else if (c.feitas === 0) etapa = "nao_iniciado";
    else etapa = "execucao";
    colunas[etapa].push(c);
  }
  Object.values(colunas).forEach((l) => l.sort((a, b) => b.atrasadas - a.atrasadas || a.feitas / a.total - b.feitas / b.total || a.nome.localeCompare(b.nome)));

  return (
    <div className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-4">
      {ETAPAS.map((e) => {
        const lista = colunas[e.chave];
        return (
          <section key={e.chave} className="flex w-72 shrink-0 flex-col rounded-2xl bg-slate-100/80 p-2">
            <header className="px-2 pb-2 pt-1">
              <div className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${e.cor}`} aria-hidden />
                <h2 className="text-sm font-semibold text-slate-800">{e.titulo}</h2>
                <span className="ml-auto rounded-full bg-white px-2 text-xs font-medium tabular-nums text-slate-600">{lista.length}</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">{e.ajuda}</p>
            </header>
            <div className="max-h-[68vh] space-y-2 overflow-y-auto px-0.5 pb-1">
              {lista.map((c) => {
                const p = pct(c.feitas, c.total);
                return (
                  <Link
                    key={c.id}
                    href={`/empresas/${c.id}`}
                    className="block rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-indigo-300 hover:shadow"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-medium leading-snug text-slate-800">{c.nome}</p>
                      {c.atrasadas > 0 && (
                        <span className="shrink-0 rounded-full bg-red-50 px-1.5 text-[10px] font-semibold text-red-700 ring-1 ring-inset ring-red-200">
                          {c.atrasadas} atras.
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <Barra valor={p} altura="h-1.5" cor={p >= 100 ? "bg-emerald-500" : "bg-indigo-500"} />
                      <span className="shrink-0 text-[11px] tabular-nums text-slate-500">
                        {c.feitas}/{c.total}
                      </span>
                    </div>
                    {e.chave === "aguardando" && (
                      <p className="mt-2 truncate rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                        {c.pendencia ?? "Pedido de documentos em aberto"}
                      </p>
                    )}
                    {c.faltam.length > 0 && (
                      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                        <span className="text-slate-400">Faltam: </span>
                        {c.faltam.slice(0, 3).map((f) => f.assunto).join(", ")}
                        {c.faltam.length > 3 && ` +${c.faltam.length - 3}`}
                      </p>
                    )}
                    {e.chave === "revisao" && <p className="mt-2 text-[11px] text-violet-700">{c.revisao} aguardando revisão</p>}
                  </Link>
                );
              })}
              {!lista.length && <p className="px-2 py-6 text-center text-xs text-slate-400">Nenhuma empresa</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
