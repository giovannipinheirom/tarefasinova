import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Campo, Cartao, Celula, LinkBotao, Selecao, Selo, Tabela, Vazio } from "@/components/ui";
import { SeloSituacao } from "@/components/selo-situacao";
import { situacaoDe } from "@/lib/dominio";
import { competencia, data, hojeISO, somarDias, um } from "@/lib/formato";
import { gerarTarefas } from "./actions";
import { BarraLote, MarcarTodasTarefas } from "./barra-lote";
import { departamentoAtivo, idsDepartamento } from "@/lib/departamento";

export const metadata = { title: "Tarefas" };

const FILTRO_SITUACAO: Record<string, string> = {
  pendentes: "Pendentes (abertas + em revisão)",
  atrasada: "Atrasadas",
  atencao: "Atenção (passou da meta)",
  acao: "Ação (já no painel)",
  hoje: "Vencem hoje",
  semana: "Vencem em 7 dias",
  concluida: "Em revisão",
  finalizada: "Finalizadas",
  dispensada: "Dispensadas",
  todas: "Todas",
};

function p(sp: Record<string, string | string[] | undefined>, k: string) {
  const v = sp[k];
  return typeof v === "string" ? v : "";
}

export default async function TarefasPage({ searchParams }: PageProps<"/tarefas">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const hoje = hojeISO();
  const situacao = p(sp, "situacao") || "pendentes";
  const dep = await departamentoAtivo();
  const resp = p(sp, "resp");
  const comp = p(sp, "comp");
  const cliente = p(sp, "cliente");
  const obrigacao = p(sp, "obrigacao");
  const busca = p(sp, "q");
  const venc = /^\d{4}-\d{2}-\d{2}$/.test(p(sp, "venc")) ? p(sp, "venc") : "";

  const supabase = await createClient();
  let q = supabase
    .from("tarefas")
    .select(
      "id, numero, tipo, assunto, competencia, data_acao, data_meta, data_vencimento, estado, pendencia, gera_multa, clientes(id, razao_social, apelido), departamentos(nome), responsavel:usuarios!tarefas_responsavel_id_fkey(nome)",
    )
    .order("data_vencimento", { ascending: true, nullsFirst: false })
    .limit(500);

  const em7 = somarDias(hoje, 7);
  switch (situacao) {
    case "pendentes":
      q = q.in("estado", ["aberta", "concluida"]);
      break;
    case "atrasada":
      q = q.eq("estado", "aberta").lt("data_vencimento", hoje);
      break;
    case "atencao":
      q = q.eq("estado", "aberta").lt("data_meta", hoje).gte("data_vencimento", hoje);
      break;
    case "acao":
      q = q.eq("estado", "aberta").lte("data_acao", hoje).gte("data_vencimento", hoje);
      break;
    case "hoje":
      q = q.eq("estado", "aberta").eq("data_vencimento", hoje);
      break;
    case "semana":
      q = q.eq("estado", "aberta").gte("data_vencimento", hoje).lte("data_vencimento", em7);
      break;
    case "concluida":
    case "finalizada":
    case "dispensada":
      q = q.eq("estado", situacao);
      break;
  }
  const filtroDepto = idsDepartamento(dep);
  if (filtroDepto) q = q.in("departamento_id", filtroDepto);
  if (resp === "sem") q = q.is("responsavel_id", null);
  else if (resp) q = q.eq("responsavel_id", resp);
  if (comp) q = q.eq("competencia", `${comp}-01`);
  if (cliente) q = q.eq("cliente_id", cliente);
  if (obrigacao) q = q.eq("obrigacao_id", obrigacao);
  if (venc) q = q.eq("data_vencimento", venc);
  if (busca) q = q.ilike("assunto", `%${busca.replace(/[%,()]/g, " ")}%`);

  const [{ data: tarefas, error }, { data: usuarios }] = await Promise.all([
    q,
    supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome"),
  ]);

  // competência padrão = mês anterior (fechamento do mês)
  const ref = new Date();
  ref.setDate(1);
  ref.setMonth(ref.getMonth() - 1);
  const compAnterior = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}`;

  return (
    <>
      <Cabecalho
        titulo={dep.nome ? `Tarefas — ${dep.nome}` : "Tarefas"}
        subtitulo={`${tarefas?.length ?? 0} tarefa(s)${tarefas?.length === 500 ? " (mostrando as 500 primeiras)" : ""}`}
        acoes={<LinkBotao href="/tarefas/nova" variante="secundario">Nova solicitação</LinkBotao>}
      />
      <Aviso erro={sp.erro ?? error?.message} ok={sp.ok} />
      {obrigacao && (
        <p className="mb-4 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-800 ring-1 ring-indigo-200">
          Mostrando só as tarefas de uma obrigação.{" "}
          <Link href={`/obrigacoes/${obrigacao}`} className="font-medium underline">
            Voltar à obrigação
          </Link>{" "}
          ·{" "}
          <Link href="/tarefas" className="underline">
            tirar filtro
          </Link>
        </p>
      )}

      {eu.admin && (
        <div className="mb-4">
          <Cartao>
            <form action={gerarTarefas} className="flex flex-wrap items-end gap-3">
              <Campo rotulo="Gerar tarefas da competência" name="competencia" type="month" defaultValue={compAnterior} required />
              <Botao>Gerar</Botao>
              <p className="text-xs text-slate-500">
                Cria as tarefas de todas as obrigações vinculadas aos clientes ativos. Pode rodar de novo sem duplicar.
              </p>
            </form>
          </Cartao>
        </div>
      )}

      <form className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_0.8fr_1.2fr_auto] lg:items-end">
        <Selecao rotulo="Situação" name="situacao" opcoes={FILTRO_SITUACAO} defaultValue={situacao} />
        <Selecao
          rotulo="Responsável"
          name="resp"
          vazio="Todos"
          defaultValue={resp}
          opcoes={[["sem", "— sem responsável —"], ...(usuarios ?? []).map((u) => [u.id, u.id === eu.id ? `${u.nome} (eu)` : u.nome] as [string, string])]}
        />
        <Campo rotulo="Competência" name="comp" type="month" defaultValue={comp} />
        <Campo rotulo="Assunto" name="q" defaultValue={busca} placeholder="Buscar…" />
        {cliente && <input type="hidden" name="cliente" value={cliente} />}
        {obrigacao && <input type="hidden" name="obrigacao" value={obrigacao} />}
        {venc && <input type="hidden" name="venc" value={venc} />}
        <Botao variante="secundario">Filtrar</Botao>
      </form>

      {tarefas?.length ? (
        <Tabela cabecalhos={[<MarcarTodasTarefas key="todas" />, "#", "Tarefa", "Cliente", "Competência", "Meta", "Vencimento", "Responsável", "Situação"]}>
          {tarefas.map((t) => {
            const cli = um(t.clientes);
            return (
              <tr key={t.id} className="hover:bg-slate-50">
                <Celula>
                  <input type="checkbox" data-lote="tarefas" value={t.id} className="h-4 w-4 rounded border-slate-300 text-indigo-600" aria-label={`Selecionar ${t.assunto}`} />
                </Celula>
                <Celula className="text-xs text-slate-400">{t.numero}</Celula>
                <Celula>
                  <Link href={`/tarefas/${t.id}`} className="font-medium text-indigo-700 hover:underline">{t.assunto}</Link>
                  <div className="text-xs text-slate-400">
                    {um(t.departamentos)?.nome}
                    {t.tipo === "solicitacao" && " · solicitação"}
                    {t.pendencia && <span className="text-amber-600"> · pendência: {t.pendencia}</span>}
                  </div>
                </Celula>
                <Celula>{cli ? cli.apelido || cli.razao_social : "—"}</Celula>
                <Celula>{competencia(t.competencia)}</Celula>
                <Celula className="text-slate-500">{data(t.data_meta)}</Celula>
                <Celula className="font-medium">
                  {data(t.data_vencimento)}
                  {t.gera_multa && <Selo classe="ml-1 bg-red-50 text-red-600 ring-red-200">multa</Selo>}
                </Celula>
                <Celula>{um(t.responsavel)?.nome ?? <span className="text-slate-400">—</span>}</Celula>
                <Celula>
                  <SeloSituacao s={situacaoDe(t, hoje)} />
                </Celula>
              </tr>
            );
          })}
        </Tabela>
      ) : (
        <Vazio>Nenhuma tarefa com esses filtros.</Vazio>
      )}
      <BarraLote admin={eu.admin} usuarios={(usuarios ?? []).map((u) => ({ id: u.id, nome: u.nome }))} />
    </>
  );
}
