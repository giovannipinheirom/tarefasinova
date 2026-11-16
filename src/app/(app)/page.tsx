import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Cabecalho, Cartao, Celula, Tabela, Vazio } from "@/components/ui";
import { SeloSituacao } from "@/components/selo-situacao";
import { situacaoDe } from "@/lib/dominio";
import { data, hojeISO, somarDias, um } from "@/lib/formato";
import { departamentoAtivo } from "@/lib/departamento";
import { CardEmpresa, type ResumoEmpresa } from "@/components/card-empresa";

const FILTROS: Record<string, string> = { todas: "Todas", atraso: "Com atraso", hoje: "Vencem hoje", semana: "Próximos 7 dias", emdia: "Em dia" };

export const metadata = { title: "Painel" };

export default async function PainelPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const busca = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const filtro = typeof sp.f === "string" && sp.f in FILTROS ? sp.f : "todas";
  const eu = await exigirUsuario();
  const hoje = hojeISO();
  const em7 = somarDias(hoje, 7);
  const supabase = await createClient();

  const dep = await departamentoAtivo();
  const filtroDepto = dep.todos ? null : dep.ids.length ? dep.ids : ["00000000-0000-0000-0000-000000000000"];
  const base = () => {
    const q = supabase.from("tarefas").select("id", { count: "exact", head: true });
    return filtroDepto ? q.in("departamento_id", filtroDepto) : q;
  };
  type Consulta = ReturnType<typeof base>;
  const contar = (filtro: (q: Consulta) => Consulta) => filtro(base());

  const [atrasadas, vencemHoje, semana, revisao, minhas, resumo] = await Promise.all([
    contar((q) => q.eq("estado", "aberta").lt("data_vencimento", hoje)),
    contar((q) => q.eq("estado", "aberta").eq("data_vencimento", hoje)),
    contar((q) => q.eq("estado", "aberta").gte("data_vencimento", hoje).lte("data_vencimento", em7)),
    contar((q) => q.eq("estado", "concluida")),
    supabase
      .from("tarefas")
      .select("id, assunto, data_acao, data_meta, data_vencimento, estado, clientes(razao_social, apelido)")
      .eq("responsavel_id", eu.id)
      .eq("estado", "aberta")
      .lte("data_acao", em7)
      .order("data_vencimento")
      .limit(30),
    supabase.rpc("painel_empresas", { p_departamentos: filtroDepto }),
  ]);

  const todas = ((resumo.data ?? []) as ResumoEmpresa[])
    .map((e) => ({ ...e, atrasadas: +e.atrasadas, hoje: +e.hoje, semana: +e.semana, abertas: +e.abertas, mes_total: +e.mes_total, mes_feitas: +e.mes_feitas }))
    .sort((a, b) => b.atrasadas - a.atrasadas || b.hoje - a.hoje || b.semana - a.semana || (a.proximo_venc ?? "9").localeCompare(b.proximo_venc ?? "9") || a.nome.localeCompare(b.nome));
  const contagem = {
    todas: todas.length,
    atraso: todas.filter((e) => e.atrasadas > 0).length,
    hoje: todas.filter((e) => e.hoje > 0).length,
    semana: todas.filter((e) => e.semana > 0).length,
    emdia: todas.filter((e) => !e.atrasadas && !e.hoje && !e.semana).length,
  } as Record<string, number>;
  const empresas = todas.filter((e) => {
    if (busca && !e.nome.toLowerCase().includes(busca)) return false;
    if (filtro === "atraso") return e.atrasadas > 0;
    if (filtro === "hoje") return e.hoje > 0;
    if (filtro === "semana") return e.semana > 0;
    if (filtro === "emdia") return !e.atrasadas && !e.hoje && !e.semana;
    return true;
  });
  const link = (f: string) => `/?f=${f}${busca ? `&q=${encodeURIComponent(busca)}` : ""}`;

  const cards = [
    { rotulo: "Atrasadas", valor: atrasadas.count ?? 0, href: "/tarefas?situacao=atrasada", cor: "text-slate-900" },
    { rotulo: "Vencem hoje", valor: vencemHoje.count ?? 0, href: "/tarefas?situacao=hoje", cor: "text-slate-900" },
    { rotulo: "Próximos 7 dias", valor: semana.count ?? 0, href: "/tarefas?situacao=semana", cor: "text-slate-900" },
    { rotulo: "Aguardando revisão", valor: revisao.count ?? 0, href: "/tarefas?situacao=concluida", cor: "text-slate-900" },
  ];

  return (
    <>
      <Cabecalho titulo={`Olá, ${eu.nome.split(" ")[0]}`} subtitulo="Visão geral das tarefas que você pode acessar" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <Link key={c.rotulo} href={c.href} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-300">
            <p className="text-xs font-medium text-slate-500">{c.rotulo}</p>
            <p className={`mt-1 text-3xl font-semibold tabular-nums ${c.cor}`}>{c.valor}</p>
          </Link>
        ))}
      </div>

      <section className="mb-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Empresas{dep.nome ? ` — ${dep.nome}` : ""}</h2>
            <p className="text-xs text-slate-500">Clique numa empresa para ver as tarefas{dep.nome ? ` do ${dep.nome}` : ""}.</p>
          </div>
          <form className="flex gap-2">
            <input type="hidden" name="f" value={filtro} />
            <input
              name="q"
              defaultValue={busca}
              placeholder="Buscar empresa…"
              className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm outline-none focus:border-indigo-500"
            />
          </form>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {Object.entries(FILTROS).map(([k, r]) => (
            <Link
              key={k}
              href={link(k)}
              className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition ${
                filtro === k ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {r} <span className={filtro === k ? "text-indigo-100" : "text-slate-400"}>{contagem[k]}</span>
            </Link>
          ))}
        </div>
        {empresas.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {empresas.map((e) => (
              <CardEmpresa key={e.cliente_id} e={e} hoje={hoje} />
            ))}
          </div>
        ) : (
          <Vazio>{resumo.error ? `Erro ao carregar: ${resumo.error.message}` : "Nenhuma empresa neste filtro."}</Vazio>
        )}
      </section>

      <Cartao titulo="Minhas tarefas para agir" acoes={<Link href={`/tarefas?resp=${eu.id}`} className="text-xs text-indigo-600 hover:underline">ver todas</Link>}>
        {minhas.data?.length ? (
          <Tabela cabecalhos={["Tarefa", "Cliente", "Meta", "Vencimento", "Situação"]}>
            {minhas.data.map((t) => {
              const cli = um(t.clientes);
              return (
                <tr key={t.id} className="hover:bg-slate-50">
                  <Celula>
                    <Link href={`/tarefas/${t.id}`} className="font-medium text-indigo-700 hover:underline">{t.assunto}</Link>
                  </Celula>
                  <Celula>{cli ? cli.apelido || cli.razao_social : "—"}</Celula>
                  <Celula className="text-slate-500">{data(t.data_meta)}</Celula>
                  <Celula className="font-medium">{data(t.data_vencimento)}</Celula>
                  <Celula>
                    <SeloSituacao s={situacaoDe(t, hoje)} />
                  </Celula>
                </tr>
              );
            })}
          </Tabela>
        ) : (
          <Vazio>Nada pendente para você nos próximos dias.</Vazio>
        )}
      </Cartao>
    </>
  );
}
