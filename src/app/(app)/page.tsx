import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Cabecalho, Cartao, Celula, Tabela, Vazio } from "@/components/ui";
import { SeloSituacao } from "@/components/selo-situacao";
import { situacaoDe } from "@/lib/dominio";
import { data, hojeISO, somarDias, um } from "@/lib/formato";
import { departamentoAtivo } from "@/lib/departamento";

export const metadata = { title: "Painel" };

export default async function PainelPage() {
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

  const [atrasadas, vencemHoje, semana, revisao, minhas] = await Promise.all([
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
  ]);

  const cards = [
    { rotulo: "Atrasadas", valor: atrasadas.count ?? 0, href: "/tarefas?situacao=atrasada", cor: "text-red-600" },
    { rotulo: "Vencem hoje", valor: vencemHoje.count ?? 0, href: "/tarefas?situacao=hoje", cor: "text-amber-600" },
    { rotulo: "Próximos 7 dias", valor: semana.count ?? 0, href: "/tarefas?situacao=semana", cor: "text-sky-600" },
    { rotulo: "Aguardando revisão", valor: revisao.count ?? 0, href: "/tarefas?situacao=concluida", cor: "text-violet-600" },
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
