import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { departamentoAtivo, idsDepartamento } from "@/lib/departamento";
import { LinkBotao, Selo } from "@/components/ui";
import { SeloSituacao } from "@/components/selo-situacao";
import { REGIMES, situacaoDe } from "@/lib/dominio";
import { competencia, data, documento, hojeISO, somarDias, um } from "@/lib/formato";

export const metadata = { title: "Empresa" };

type Tarefa = {
  id: string;
  assunto: string;
  competencia: string | null;
  estado: string;
  data_acao: string | null;
  data_meta: string | null;
  data_vencimento: string | null;
  data_conclusao: string | null;
  pendencia: string | null;
  gera_multa: boolean;
  departamentos: { nome: string } | { nome: string }[] | null;
  responsavel: { nome: string } | { nome: string }[] | null;
};

const GRUPOS = [
  { chave: "atrasadas", titulo: "Atrasadas", cor: "bg-red-500", vazio: "Nenhuma tarefa atrasada." },
  { chave: "hoje", titulo: "Vencem hoje", cor: "bg-amber-400", vazio: "Nada vence hoje." },
  { chave: "semana", titulo: "Próximos 7 dias", cor: "bg-sky-500", vazio: "Nada nos próximos 7 dias." },
  { chave: "depois", titulo: "Mais adiante", cor: "bg-slate-300", vazio: "Nenhuma outra tarefa em aberto." },
  { chave: "revisao", titulo: "Aguardando revisão", cor: "bg-violet-500", vazio: "Nada aguardando revisão." },
  { chave: "feitas", titulo: "Concluídas nos últimos 30 dias", cor: "bg-emerald-500", vazio: "Nenhuma conclusão recente." },
] as const;

export default async function EmpresaPage({ params, searchParams }: PageProps<"/empresas/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const aba = typeof sp.aba === "string" ? sp.aba : "abertas";
  await exigirUsuario();
  const dep = await departamentoAtivo();
  const filtroDepto = idsDepartamento(dep);
  const hoje = hojeISO();
  const em7 = somarDias(hoje, 7);
  const ha30 = somarDias(hoje, -30);
  const supabase = await createClient();

  let q = supabase
    .from("tarefas")
    .select(
      "id, assunto, competencia, estado, data_acao, data_meta, data_vencimento, data_conclusao, pendencia, gera_multa, departamentos(nome), responsavel:usuarios!tarefas_responsavel_id_fkey(nome)",
    )
    .eq("cliente_id", id)
    .or(`estado.in.(aberta,concluida),and(estado.eq.finalizada,data_conclusao.gte.${ha30})`)
    .order("data_vencimento", { ascending: true })
    .limit(400);
  if (filtroDepto) q = q.in("departamento_id", filtroDepto);

  const [{ data: cliente }, { data: linhas }, { data: parts }, { data: resps }] = await Promise.all([
    supabase.from("clientes").select("id, razao_social, apelido, tipo_inscricao, inscricao, regime_tributario, status").eq("id", id).maybeSingle(),
    q,
    supabase.from("cliente_particularidades").select("particularidades(nome)").eq("cliente_id", id),
    supabase.from("cliente_responsaveis").select("departamento_id, departamentos(nome), usuarios(nome)").eq("cliente_id", id),
  ]);
  if (!cliente) notFound();

  const tarefas = (linhas ?? []) as Tarefa[];
  const grupos: Record<string, Tarefa[]> = { atrasadas: [], hoje: [], semana: [], depois: [], revisao: [], feitas: [] };
  for (const t of tarefas) {
    const v = t.data_vencimento ?? "9999-12-31";
    if (t.estado === "finalizada") grupos.feitas.push(t);
    else if (t.estado === "concluida") grupos.revisao.push(t);
    else if (v < hoje) grupos.atrasadas.push(t);
    else if (v === hoje) grupos.hoje.push(t);
    else if (v <= em7) grupos.semana.push(t);
    else grupos.depois.push(t);
  }
  grupos.feitas.reverse();

  const nome = cliente.apelido || cliente.razao_social;
  const perfil = (parts ?? []).map((p) => um(p.particularidades)?.nome).filter(Boolean);
  const responsaveis = (resps ?? []).filter((r) => !filtroDepto || filtroDepto.includes(r.departamento_id));
  const visiveis = GRUPOS.filter((g) => (aba === "concluidas" ? g.chave === "feitas" : g.chave !== "feitas"));

  const numeros = [
    { rotulo: "Atrasadas", valor: grupos.atrasadas.length, cor: "text-red-600" },
    { rotulo: "Vencem hoje", valor: grupos.hoje.length, cor: "text-amber-600" },
    { rotulo: "Próximos 7 dias", valor: grupos.semana.length, cor: "text-sky-600" },
    { rotulo: "Em revisão", valor: grupos.revisao.length, cor: "text-violet-600" },
    { rotulo: "Concluídas (30 dias)", valor: grupos.feitas.length, cor: "text-emerald-600" },
  ];

  return (
    <>
      <div className="mb-4">
        <Link href="/" className="text-sm text-slate-500 hover:text-indigo-700">← Painel</Link>
      </div>

      {/* Cabeçalho da empresa */}
      <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-semibold text-white">
              {nome.replace(/[^\p{L}]/gu, "").slice(0, 2).toUpperCase() || "?"}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold text-slate-900">{nome}</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                {documento(cliente.tipo_inscricao, cliente.inscricao)}
                {" · "}
                {cliente.regime_tributario ? REGIMES[cliente.regime_tributario] : "Regime não definido"}
                {dep.nome && <> · <span className="font-medium text-indigo-700">{dep.nome}</span></>}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {perfil.map((p) => <Selo key={p}>{p}</Selo>)}
                {responsaveis.map((r) => (
                  <Selo key={r.departamento_id} classe="bg-indigo-50 text-indigo-700 ring-indigo-200">
                    {um(r.departamentos)?.nome}: {um(r.usuarios)?.nome}
                  </Selo>
                ))}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <LinkBotao href={`/clientes/${id}`} variante="secundario">Ficha do cliente</LinkBotao>
            <LinkBotao href={`/tarefas?cliente=${id}&situacao=todas`} variante="secundario">Lista completa</LinkBotao>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {numeros.map((n) => (
            <div key={n.rotulo} className="rounded-xl bg-slate-50 px-3 py-2.5">
              <p className={`text-2xl font-semibold tabular-nums ${n.valor ? n.cor : "text-slate-300"}`}>{n.valor}</p>
              <p className="text-xs text-slate-500">{n.rotulo}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Abas */}
      <div className="mb-4 flex gap-1 rounded-xl bg-slate-100 p-1 text-sm sm:w-fit">
        {[
          ["abertas", "Em aberto"],
          ["concluidas", "Concluídas"],
        ].map(([k, r]) => (
          <Link
            key={k}
            href={`/empresas/${id}?aba=${k}`}
            className={`flex-1 rounded-lg px-4 py-1.5 text-center font-medium transition sm:flex-none ${
              aba === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {r}
          </Link>
        ))}
      </div>

      {/* Grupos de tarefas */}
      <div className="space-y-5">
        {visiveis.map((g) => {
          const lista = grupos[g.chave];
          if (!lista.length && (g.chave === "depois" || g.chave === "revisao")) return null;
          return (
            <section key={g.chave} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
                <span className={`h-2.5 w-2.5 rounded-full ${g.cor}`} aria-hidden />
                <h2 className="text-sm font-semibold text-slate-800">{g.titulo}</h2>
                <span className="rounded-full bg-slate-100 px-2 text-xs font-medium tabular-nums text-slate-600">{lista.length}</span>
              </header>
              {lista.length ? (
                <ul className="divide-y divide-slate-100">
                  {lista.map((t) => (
                    <li key={t.id}>
                      <Link
                        href={`/tarefas/${t.id}`}
                        className="grid items-center gap-x-4 gap-y-1 px-5 py-3 transition hover:bg-slate-50 sm:grid-cols-[1fr_110px_110px_140px_110px]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800">{t.assunto}</p>
                          <p className="truncate text-xs text-slate-400">
                            {!dep.id && `${um(t.departamentos)?.nome ?? ""} · `}
                            {t.competencia ? `competência ${competencia(t.competencia)}` : ""}
                            {t.pendencia && <span className="text-amber-600"> · {t.pendencia}</span>}
                          </p>
                        </div>
                        <div className="text-xs">
                          <span className="text-slate-400 sm:hidden">Meta </span>
                          <span className="text-slate-500">{data(t.data_meta)}</span>
                        </div>
                        <div className="text-xs">
                          <span className="text-slate-400 sm:hidden">Vence </span>
                          <span className="font-medium text-slate-800">{data(t.data_vencimento)}</span>
                          {t.gera_multa && t.estado === "aberta" && <span className="ml-1 text-[10px] text-red-500">multa</span>}
                        </div>
                        <div className="truncate text-xs text-slate-500">{um(t.responsavel)?.nome ?? "Sem responsável"}</div>
                        <div className="sm:text-right">
                          <SeloSituacao s={situacaoDe(t, hoje)} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-4 text-sm text-slate-400">{g.vazio}</p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
