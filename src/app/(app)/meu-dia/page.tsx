import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { departamentoAtivo, idsDepartamento } from "@/lib/departamento";
import { corDepartamento } from "@/lib/cores";
import { hojeISO, somarDias, um } from "@/lib/formato";
import { LinhaTarefa, type ItemDia } from "./linha-tarefa";

export const metadata = { title: "Meu dia" };

type Linha = {
  id: string;
  assunto: string;
  cliente_id: string | null;
  data_vencimento: string | null;
  data_meta: string | null;
  pendencia: string | null;
  estado: string;
  gera_multa: boolean;
  clientes: { apelido: string | null; razao_social: string } | { apelido: string | null; razao_social: string }[] | null;
  departamentos: { nome: string } | { nome: string }[] | null;
};

const SELECT =
  "id, assunto, cliente_id, data_vencimento, data_meta, pendencia, estado, gera_multa, clientes(apelido, razao_social), departamentos(nome)";

function paraItem(t: Linha): ItemDia {
  const c = um(t.clientes);
  const d = um(t.departamentos)?.nome ?? "";
  return {
    id: t.id,
    assunto: t.assunto,
    empresa: c?.apelido || c?.razao_social || "Interno",
    cliente_id: t.cliente_id,
    venc: t.data_vencimento,
    meta: t.data_meta,
    pendencia: t.pendencia,
    estado: t.estado,
    depto: d,
    corDepto: corDepartamento(d).ponto,
    multa: t.gera_multa,
  };
}

const SAUDACAO = (h: number) => (h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite");

export default async function MeuDiaPage() {
  const eu = await exigirUsuario();
  const dep = await departamentoAtivo();
  const filtro = idsDepartamento(dep);
  const hoje = hojeISO();
  const em7 = somarDias(hoje, 7);
  const em30 = somarDias(hoje, 30);
  const supabase = await createClient();

  let minhas = supabase
    .from("tarefas")
    .select(SELECT)
    .eq("responsavel_id", eu.id)
    .in("estado", ["aberta", "concluida"])
    .lte("data_vencimento", em30)
    .order("data_vencimento")
    .limit(400);
  let livres = supabase
    .from("tarefas")
    .select(SELECT)
    .is("responsavel_id", null)
    .eq("estado", "aberta")
    .lte("data_vencimento", em7)
    .order("data_vencimento")
    .limit(30);
  if (filtro) {
    minhas = minhas.in("departamento_id", filtro);
    livres = livres.in("departamento_id", filtro);
  }
  const [{ data: m }, { data: l }, { count: feitasHoje }] = await Promise.all([
    minhas,
    livres,
    supabase
      .from("tarefas")
      .select("id", { count: "exact", head: true })
      .eq("concluidor_id", eu.id)
      .gte("data_conclusao", `${hoje}T00:00:00-03:00`),
  ]);

  const itens = ((m ?? []) as Linha[]).map(paraItem);
  const grupos = [
    { chave: "atrasadas", titulo: "Atrasadas", cor: "bg-red-500", itens: itens.filter((t) => t.estado === "aberta" && !t.pendencia && t.venc! < hoje) },
    { chave: "hoje", titulo: "Para hoje", cor: "bg-amber-400", itens: itens.filter((t) => t.estado === "aberta" && !t.pendencia && t.venc === hoje) },
    { chave: "semana", titulo: "Próximos 7 dias", cor: "bg-sky-500", itens: itens.filter((t) => t.estado === "aberta" && !t.pendencia && t.venc! > hoje && t.venc! <= em7) },
    { chave: "cliente", titulo: "Aguardando cliente", cor: "bg-amber-300", itens: itens.filter((t) => t.estado === "aberta" && !!t.pendencia) },
    { chave: "revisao", titulo: "Em revisão", cor: "bg-violet-500", itens: itens.filter((t) => t.estado === "concluida") },
    { chave: "depois", titulo: "Mais adiante (até 30 dias)", cor: "bg-slate-300", itens: itens.filter((t) => t.estado === "aberta" && !t.pendencia && t.venc! > em7) },
  ];
  const semResponsavel = ((l ?? []) as Linha[]).map(paraItem);
  const hora = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  const abertas = itens.filter((t) => t.estado === "aberta").length;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            {new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" })}
          </p>
          <h1 className="text-2xl font-semibold text-slate-900">
            {SAUDACAO(hora)}, {eu.nome.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {abertas ? `Você tem ${abertas} tarefa(s) em aberto nos próximos 30 dias${dep.nome ? ` no ${dep.nome}` : ""}.` : "Nada em aberto para você agora."}
          </p>
        </div>
        <div className="flex gap-3">
          {[
            { r: "Atrasadas", v: grupos[0].itens.length, c: "text-red-600" },
            { r: "Hoje", v: grupos[1].itens.length, c: "text-amber-600" },
            { r: "Feitas hoje", v: feitasHoje ?? 0, c: "text-emerald-600" },
          ].map((x) => (
            <div key={x.r} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-center shadow-sm">
              <p className={`text-xl font-semibold tabular-nums ${x.v ? x.c : "text-slate-300"}`}>{x.v}</p>
              <p className="text-[11px] text-slate-500">{x.r}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          {grupos
            .filter((g) => g.itens.length || g.chave === "hoje")
            .map((g) => (
              <section key={g.chave} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${g.cor}`} aria-hidden />
                  <h2 className="text-sm font-semibold text-slate-800">{g.titulo}</h2>
                  <span className="rounded-full bg-slate-100 px-2 text-xs font-medium tabular-nums text-slate-600">{g.itens.length}</span>
                </header>
                {g.itens.length ? (
                  <ul className="divide-y divide-slate-100">
                    {g.itens.map((t) => (
                      <LinhaTarefa key={t.id} t={t} hoje={hoje} />
                    ))}
                  </ul>
                ) : (
                  <p className="px-4 py-4 text-sm text-slate-400">Nada vence hoje. 👌</p>
                )}
              </section>
            ))}
          {!itens.length && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
              <p className="font-medium text-slate-800">Nenhuma tarefa atribuída a você ainda.</p>
              <p className="mt-1">
                As tarefas chegam pela carteira de cada pessoa.{" "}
                {eu.admin ? (
                  <>
                    Distribua as empresas em <Link href="/carteiras" className="text-indigo-700 underline">Carteiras</Link>.
                  </>
                ) : (
                  "Peça ao administrador para distribuir as empresas, ou pegue tarefas livres ao lado."
                )}
              </p>
            </div>
          )}
        </div>

        <aside>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <header className="border-b border-slate-100 px-4 py-2.5">
              <h2 className="text-sm font-semibold text-slate-800">Sem responsável{dep.nome ? ` — ${dep.nome}` : ""}</h2>
              <p className="text-xs text-slate-500">Vencem nos próximos 7 dias ou já venceram. Clique em Pegar para assumir.</p>
            </header>
            {semResponsavel.length ? (
              <ul className="divide-y divide-slate-100">
                {semResponsavel.map((t) => (
                  <LinhaTarefa key={t.id} t={t} hoje={hoje} modo="livre" />
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-sm text-slate-400">Tudo tem dono. 👍</p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
