import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Campo, Cartao, LinkBotao, Marcador, Selecao, Selo } from "@/components/ui";
import { TIPOS_ATIVIDADE } from "@/lib/dominio";
import { hojeISO, um } from "@/lib/formato";
import { FormObrigacao } from "../form-obrigacao";
import {
  adicionarAtividade,
  alternarVinculo,
  aplicarNasTarefas,
  excluirObrigacao,
  gerarDaObrigacao,
  moverAtividade,
  removerAtividade,
  removerVinculo,
  salvarObrigacao,
  vincularEmpresas,
} from "../actions";
import { VincularEmpresas } from "./vincular-empresas";

export const metadata = { title: "Obrigação" };

export default async function ObrigacaoPage({ params, searchParams }: PageProps<"/obrigacoes/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  await exigirAdmin();
  const supabase = await createClient();
  const [{ data: o }, { data: deptos }, { data: parts }, { data: atividades }, { data: vinculos }, { data: clientes }, { count: abertas }] =
    await Promise.all([
      supabase.from("obrigacoes").select("*").eq("id", id).maybeSingle(),
      supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
      supabase.from("particularidades").select("id, nome").order("nome"),
      supabase.from("obrigacao_atividades").select("*").eq("obrigacao_id", id).order("ordem"),
      supabase.from("cliente_obrigacoes").select("id, ativa, cliente_id, clientes(id, razao_social, apelido)").eq("obrigacao_id", id).limit(1000),
      supabase.from("clientes").select("id, razao_social, apelido, regime_tributario").eq("status", "ativo").order("razao_social").limit(2000),
      supabase.from("tarefas").select("id", { count: "exact", head: true }).eq("obrigacao_id", id).eq("estado", "aberta"),
    ]);
  if (!o) notFound();

  const vinculados = new Set((vinculos ?? []).map((v) => v.cliente_id));
  const naoVinculados = (clientes ?? [])
    .filter((c) => !vinculados.has(c.id))
    .map((c) => ({ id: c.id, nome: c.apelido || c.razao_social, regime: c.regime_tributario }));
  const listaVinculos = [...(vinculos ?? [])]
    .map((v) => ({ ...v, nome: um(v.clientes)?.apelido || um(v.clientes)?.razao_social || "—" }))
    .sort((a, b) => Number(b.ativa) - Number(a.ativa) || a.nome.localeCompare(b.nome));
  const hoje = hojeISO();
  const compAnterior = (() => {
    const d = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 7);
  })();
  const ativos = listaVinculos.filter((v) => v.ativa).length;

  return (
    <>
      <Cabecalho
        titulo={o.nome}
        subtitulo={o.descricao ?? undefined}
        acoes={
          <>
            <LinkBotao href={`/tarefas?obrigacao=${id}`} variante="secundario">
              Ver tarefas ({abertas ?? 0} em aberto)
            </LinkBotao>
            <LinkBotao href="/obrigacoes" variante="secundario">
              Voltar
            </LinkBotao>
          </>
        }
      />
      <Aviso erro={sp.erro} ok={sp.ok} />
      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <FormObrigacao acao={salvarObrigacao.bind(null, id)} o={o} departamentos={deptos ?? []} particularidades={parts ?? []} />

          <Cartao titulo="Aplicar mudanças às tarefas já geradas">
            <form action={aplicarNasTarefas.bind(null, id)} className="space-y-3">
              <p className="text-sm text-slate-600">
                Depois de salvar a obrigação ou mudar o checklist, atualize as <b>{abertas ?? 0} tarefa(s) em aberto</b> dela. Tarefas
                concluídas não mudam.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Marcador rotulo="Recalcular vencimento, meta e data em que aparece" name="datas" defaultChecked />
                <Marcador rotulo="Não mexer nas que foram prorrogadas à mão" name="manter_prorrogadas" defaultChecked />
                <Marcador rotulo="Atualizar o nome (assunto) das tarefas" name="nome" defaultChecked />
                <Marcador rotulo="Acrescentar itens novos do checklist" name="checklist" defaultChecked />
              </div>
              <p className="text-xs text-slate-500">Departamento, “gera multa” e “exige revisão” sempre acompanham a obrigação.</p>
              <div className="flex justify-end">
                <Botao disabled={!abertas}>Aplicar às tarefas em aberto</Botao>
              </div>
            </form>
          </Cartao>

          <Cartao titulo="Gerar tarefas desta obrigação">
            <form action={gerarDaObrigacao.bind(null, id)} className="flex flex-wrap items-end gap-3">
              <Campo rotulo="Competência" name="competencia" type="month" defaultValue={compAnterior} required />
              <Botao variante="secundario">Gerar para as {ativos} empresa(s) vinculadas</Botao>
              <p className="w-full text-xs text-slate-500">Só cria o que ainda não existe. Útil depois de vincular empresas ou corrigir uma geração.</p>
            </form>
          </Cartao>

          <Cartao titulo="Apagar obrigação">
            <form action={excluirObrigacao.bind(null, id)} className="space-y-3">
              <p className="text-sm text-slate-600">
                Apaga a obrigação, os vínculos com as empresas e <b>todas as tarefas dela</b> (abertas e concluídas). Ela some do mapa de
                obrigações. Se quiser só parar de gerar tarefas novas, desmarque “Ativa” acima.
              </p>
              <Marcador rotulo="Confirmo que quero apagar esta obrigação e as tarefas dela (não dá para desfazer)" name="confirmar" value="sim" />
              <div className="flex justify-end">
                <Botao variante="perigo">Apagar obrigação</Botao>
              </div>
            </form>
          </Cartao>
        </div>

        <div className="space-y-6">
          <Cartao titulo="Checklist da tarefa">
            <ol className="mb-4 space-y-2 text-sm">
              {(atividades ?? []).map((a, i, l) => (
                <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
                  <span className="min-w-0">
                    <span className="mr-2 text-slate-400">{i + 1}.</span>
                    {a.titulo}
                    <Selo classe="ml-2 bg-slate-50 text-slate-500 ring-slate-200">{TIPOS_ATIVIDADE[a.tipo] ?? a.tipo}</Selo>
                    {!a.obrigatoria && <span className="ml-1 text-xs text-slate-400">(opcional)</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {i > 0 && (
                      <form action={moverAtividade.bind(null, id, a.id, -1)}>
                        <button className="px-1 text-slate-400 hover:text-slate-700" aria-label="Subir">↑</button>
                      </form>
                    )}
                    {i < l.length - 1 && (
                      <form action={moverAtividade.bind(null, id, a.id, 1)}>
                        <button className="px-1 text-slate-400 hover:text-slate-700" aria-label="Descer">↓</button>
                      </form>
                    )}
                    <form action={removerAtividade.bind(null, id, a.id)}>
                      <button className="text-xs text-red-600 hover:underline">Remover</button>
                    </form>
                  </span>
                </li>
              ))}
              {!atividades?.length && <li className="text-slate-400">Sem atividades. A tarefa terá só o botão concluir.</li>}
            </ol>
            <form action={adicionarAtividade.bind(null, id)} className="space-y-3">
              <Campo rotulo="Nova atividade" name="titulo" placeholder="Ex.: Anexar guia DARF" required />
              <Selecao rotulo="Tipo" name="tipo" opcoes={TIPOS_ATIVIDADE} defaultValue="C" />
              <Marcador rotulo="Obrigatória para concluir" name="obrigatoria" defaultChecked />
              <Botao variante="secundario" className="w-full">Adicionar</Botao>
            </form>
          </Cartao>

          <Cartao titulo={`Empresas vinculadas (${ativos})`}>
            <ul className="mb-4 max-h-80 divide-y divide-slate-100 overflow-y-auto text-sm">
              {listaVinculos.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-2 py-1.5">
                  <Link href={`/clientes/${v.cliente_id}`} className={`min-w-0 truncate hover:underline ${v.ativa ? "" : "text-slate-400 line-through"}`}>
                    {v.nome}
                  </Link>
                  <span className="flex shrink-0 gap-2 text-xs">
                    <form action={alternarVinculo.bind(null, id, v.id, !v.ativa)}>
                      <button className="text-slate-500 hover:underline">{v.ativa ? "pausar" : "reativar"}</button>
                    </form>
                    <form action={removerVinculo.bind(null, id, v.id)}>
                      <button className="text-red-600 hover:underline">remover</button>
                    </form>
                  </span>
                </li>
              ))}
              {!listaVinculos.length && <li className="py-2 text-slate-400">Nenhuma empresa vinculada.</li>}
            </ul>
            <p className="mb-2 text-xs font-medium text-slate-600">Vincular mais empresas</p>
            <VincularEmpresas acao={vincularEmpresas.bind(null, id)} opcoes={naoVinculados} competenciaPadrao={compAnterior} />
          </Cartao>
        </div>
      </div>
    </>
  );
}
