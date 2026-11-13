import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Botao, Cabecalho, LinkBotao, Selecao } from "@/components/ui";
import { SITUACOES, situacaoDe } from "@/lib/dominio";
import { hojeISO, somarDias, um } from "@/lib/formato";

export const metadata = { title: "Calendário" };

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const POR_DIA = 4;

function p(sp: Record<string, string | string[] | undefined>, k: string) {
  const v = sp[k];
  return typeof v === "string" ? v : "";
}

function deslocarMes(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function CalendarioPage({ searchParams }: PageProps<"/calendario">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const hoje = hojeISO();
  const mes = /^\d{4}-\d{2}$/.test(p(sp, "mes")) ? p(sp, "mes") : hoje.slice(0, 7);
  const resp = p(sp, "resp") || (eu.admin ? "" : eu.id);
  const depto = p(sp, "depto");

  const [ano, numMes] = mes.split("-").map(Number);
  const inicioMes = `${mes}-01`;
  const fimMes = somarDias(`${deslocarMes(mes, 1)}-01`, -1);
  // grade começa na segunda-feira antes (ou no) dia 1º
  const dow = (new Date(Date.UTC(ano, numMes - 1, 1)).getUTCDay() + 6) % 7;
  const inicioGrade = somarDias(inicioMes, -dow);
  const dias = Array.from({ length: 42 }, (_, i) => somarDias(inicioGrade, i));
  const fimGrade = dias[41];

  const supabase = await createClient();
  let q = supabase
    .from("tarefas")
    .select("id, assunto, estado, data_acao, data_meta, data_vencimento, clientes(apelido, razao_social)")
    .gte("data_vencimento", inicioGrade)
    .lte("data_vencimento", fimGrade)
    .neq("estado", "dispensada")
    .order("assunto")
    .limit(3000);
  if (resp) q = q.eq("responsavel_id", resp);
  if (depto) q = q.eq("departamento_id", depto);

  const [{ data: tarefas }, { data: feriados }, { data: usuarios }, { data: deptos }] = await Promise.all([
    q,
    supabase.from("feriados").select("data, nome").eq("abrangencia", "nacional").gte("data", inicioGrade).lte("data", fimGrade),
    supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
  ]);

  const porDia = new Map<string, NonNullable<typeof tarefas>>();
  for (const t of tarefas ?? []) {
    const k = t.data_vencimento as string;
    porDia.set(k, [...(porDia.get(k) ?? []), t]);
  }
  const feriado = new Map((feriados ?? []).map((f) => [f.data, f.nome]));
  const filtros = new URLSearchParams({ ...(resp && { resp }), ...(depto && { depto }) }).toString();
  const link = (m: string) => `/calendario?mes=${m}${filtros ? `&${filtros}` : ""}`;

  return (
    <>
      <Cabecalho
        titulo={`${MESES[numMes - 1][0].toUpperCase()}${MESES[numMes - 1].slice(1)} de ${ano}`}
        subtitulo={`${tarefas?.length ?? 0} vencimento(s) no período`}
        acoes={
          <>
            <LinkBotao href={link(deslocarMes(mes, -1))} variante="secundario">← Anterior</LinkBotao>
            <LinkBotao href={link(hoje.slice(0, 7))} variante="secundario">Hoje</LinkBotao>
            <LinkBotao href={link(deslocarMes(mes, 1))} variante="secundario">Próximo →</LinkBotao>
          </>
        }
      />

      <form className="mb-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <input type="hidden" name="mes" value={mes} />
        <Selecao
          rotulo="Responsável"
          name="resp"
          vazio="Todos"
          defaultValue={resp}
          opcoes={(usuarios ?? []).map((u) => [u.id, u.id === eu.id ? `${u.nome} (eu)` : u.nome] as [string, string])}
        />
        <Selecao rotulo="Departamento" name="depto" vazio="Todos" defaultValue={depto} opcoes={(deptos ?? []).map((d) => [d.id, d.nome] as [string, string])} />
        <Botao variante="secundario">Filtrar</Botao>
      </form>

      <div className="overflow-x-auto">
        <div className="grid min-w-[760px] grid-cols-7 overflow-hidden rounded-xl border border-slate-200 bg-slate-200 [gap:1px]">
          {DIAS.map((d) => (
            <div key={d} className="bg-slate-50 px-2 py-1.5 text-xs font-semibold uppercase text-slate-500">{d}</div>
          ))}
          {dias.map((d, i) => {
            const lista = porDia.get(d) ?? [];
            const foraDoMes = d < inicioMes || d > fimMes;
            const fimDeSemana = i % 7 >= 5;
            return (
              <div
                key={d}
                className={`min-h-28 p-1.5 ${foraDoMes ? "bg-slate-50/70" : fimDeSemana || feriado.has(d) ? "bg-slate-50" : "bg-white"}`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                      d === hoje ? "bg-indigo-600 font-semibold text-white" : foraDoMes ? "text-slate-300" : "text-slate-600"
                    }`}
                  >
                    {Number(d.slice(8))}
                  </span>
                  {feriado.has(d) && <span className="truncate text-[10px] text-rose-500" title={feriado.get(d)}>{feriado.get(d)}</span>}
                </div>
                <ul className="space-y-0.5">
                  {lista.slice(0, POR_DIA).map((t) => {
                    const s = situacaoDe(t, hoje);
                    const cli = um(t.clientes);
                    return (
                      <li key={t.id}>
                        <Link
                          href={`/tarefas/${t.id}`}
                          title={`${t.assunto}${cli ? " — " + (cli.apelido || cli.razao_social) : ""}`}
                          className={`block truncate rounded px-1.5 py-0.5 text-[11px] ring-1 ring-inset ${SITUACOES[s].classe}`}
                        >
                          {t.assunto}
                          {cli && <span className="opacity-70"> · {cli.apelido || cli.razao_social}</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {lista.length > POR_DIA && (
                  <Link
                    href={`/tarefas?situacao=todas&venc=${d}${resp ? `&resp=${resp}` : ""}${depto ? `&depto=${depto}` : ""}`}
                    className="mt-0.5 block px-1.5 text-[11px] font-medium text-indigo-600 hover:underline"
                  >
                    +{lista.length - POR_DIA} mais
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-500">
        {(["acao", "atencao", "atrasada", "concluida", "finalizada"] as const).map((s) => (
          <span key={s} className={`rounded px-1.5 py-0.5 ring-1 ring-inset ${SITUACOES[s].classe}`}>{SITUACOES[s].rotulo}</span>
        ))}
      </div>
    </>
  );
}
