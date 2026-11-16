import Link from "next/link";
import { REGIMES } from "@/lib/dominio";

export type ResumoEmpresa = {
  cliente_id: string;
  nome: string;
  regime: string | null;
  atrasadas: number;
  hoje: number;
  semana: number;
  abertas: number;
  mes_total: number;
  mes_feitas: number;
  proximo_venc: string | null;
  proximas: { id: string; assunto: string; venc: string }[];
};

function iniciais(nome: string) {
  const p = nome.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter((x) => !/^\d+$/.test(x));
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase() || "?";
}

function dataCurta(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

/** Estado geral da empresa: define a cor da faixa lateral e o selo. */
function estado(e: ResumoEmpresa) {
  if (e.atrasadas > 0) return { faixa: "bg-red-500", selo: "bg-red-50 text-red-700 ring-red-200", rotulo: "Com atraso" };
  if (e.hoje > 0) return { faixa: "bg-amber-400", selo: "bg-amber-50 text-amber-800 ring-amber-200", rotulo: "Vence hoje" };
  if (e.semana > 0) return { faixa: "bg-sky-500", selo: "bg-sky-50 text-sky-700 ring-sky-200", rotulo: "Esta semana" };
  return { faixa: "bg-emerald-500", selo: "bg-emerald-50 text-emerald-700 ring-emerald-200", rotulo: "Em dia" };
}

export function CardEmpresa({ e, hoje }: { e: ResumoEmpresa; hoje: string }) {
  const est = estado(e);
  const pct = e.mes_total ? Math.round((e.mes_feitas / e.mes_total) * 100) : null;
  const numeros = [
    { rotulo: "Atrasadas", valor: e.atrasadas, cor: e.atrasadas ? "text-red-600" : "text-slate-300" },
    { rotulo: "Hoje", valor: e.hoje, cor: e.hoje ? "text-amber-600" : "text-slate-300" },
    { rotulo: "7 dias", valor: e.semana, cor: e.semana ? "text-sky-600" : "text-slate-300" },
    { rotulo: "Em aberto", valor: e.abertas, cor: e.abertas ? "text-slate-800" : "text-slate-300" },
  ];

  return (
    <Link
      href={`/empresas/${e.cliente_id}`}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${est.faixa}`} aria-hidden />

      {/* Cabeçalho */}
      <div className="flex items-start gap-3 px-5 pb-3 pt-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-sm font-semibold text-indigo-700">
          {iniciais(e.nome)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-900 group-hover:text-indigo-700" title={e.nome}>
            {e.nome}
          </p>
          <p className="truncate text-xs text-slate-500">{e.regime ? REGIMES[e.regime] ?? e.regime : "Regime não definido"}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${est.selo}`}>{est.rotulo}</span>
      </div>

      {/* Números */}
      <div className="mx-5 grid grid-cols-4 divide-x divide-slate-100 rounded-xl bg-slate-50 py-2.5">
        {numeros.map((n) => (
          <div key={n.rotulo} className="text-center">
            <p className={`text-lg font-semibold tabular-nums leading-tight ${n.cor}`}>{n.valor}</p>
            <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{n.rotulo}</p>
          </div>
        ))}
      </div>

      {/* Andamento do mês */}
      <div className="px-5 pt-3">
        <div className="mb-1 flex justify-between text-[11px] text-slate-500">
          <span>Entregas do mês</span>
          <span className="tabular-nums">{pct == null ? "—" : `${e.mes_feitas}/${e.mes_total} · ${pct}%`}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${pct ?? 0}%` }} />
        </div>
      </div>

      {/* Próximas tarefas */}
      <div className="flex-1 px-5 pb-4 pt-3">
        {e.proximas.length ? (
          <ul className="space-y-1.5">
            {e.proximas.map((t) => {
              const atrasada = t.venc < hoje;
              const deHoje = t.venc === hoje;
              return (
                <li key={t.id} className="flex items-center gap-2 text-xs">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${atrasada ? "bg-red-500" : deHoje ? "bg-amber-400" : "bg-slate-300"}`}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-slate-700" title={t.assunto}>
                    {t.assunto}
                  </span>
                  <span className={`shrink-0 tabular-nums ${atrasada ? "font-medium text-red-600" : deHoje ? "font-medium text-amber-700" : "text-slate-400"}`}>
                    {dataCurta(t.venc)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-emerald-700">Nenhuma tarefa em aberto 🎉</p>
        )}
      </div>
    </Link>
  );
}
