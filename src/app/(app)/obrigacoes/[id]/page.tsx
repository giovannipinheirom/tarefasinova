import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Campo, Cartao, LinkBotao, Marcador, Selecao, Selo } from "@/components/ui";
import { TIPOS_ATIVIDADE } from "@/lib/dominio";
import { um } from "@/lib/formato";
import { FormObrigacao } from "../form-obrigacao";
import { adicionarAtividade, removerAtividade, salvarObrigacao } from "../actions";

export const metadata = { title: "Obrigação" };

export default async function ObrigacaoPage({ params, searchParams }: PageProps<"/obrigacoes/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  await exigirAdmin();
  const supabase = await createClient();
  const [{ data: o }, { data: deptos }, { data: parts }, { data: atividades }, { data: clientes }] = await Promise.all([
    supabase.from("obrigacoes").select("*").eq("id", id).maybeSingle(),
    supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("particularidades").select("id, nome").order("nome"),
    supabase.from("obrigacao_atividades").select("*").eq("obrigacao_id", id).order("ordem"),
    supabase
      .from("cliente_obrigacoes")
      .select("id, ativa, clientes(id, razao_social)")
      .eq("obrigacao_id", id)
      .limit(300),
  ]);
  if (!o) notFound();

  return (
    <>
      <Cabecalho titulo={o.nome} subtitulo={o.descricao ?? undefined} acoes={<LinkBotao href="/obrigacoes" variante="secundario">Voltar</LinkBotao>} />
      <Aviso erro={sp.erro} ok={sp.ok} />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <FormObrigacao acao={salvarObrigacao.bind(null, id)} o={o} departamentos={deptos ?? []} particularidades={parts ?? []} />

        <div className="space-y-6">
          <Cartao titulo="Checklist da tarefa">
            <ol className="mb-4 space-y-2 text-sm">
              {(atividades ?? []).map((a, i) => (
                <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
                  <span>
                    <span className="mr-2 text-slate-400">{i + 1}.</span>
                    {a.titulo}
                    <Selo classe="ml-2 bg-slate-50 text-slate-500 ring-slate-200">{TIPOS_ATIVIDADE[a.tipo] ?? a.tipo}</Selo>
                    {!a.obrigatoria && <span className="ml-1 text-xs text-slate-400">(opcional)</span>}
                  </span>
                  <form action={removerAtividade.bind(null, id, a.id)}>
                    <button className="text-xs text-red-600 hover:underline">Remover</button>
                  </form>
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

          <Cartao titulo={`Clientes vinculados (${clientes?.length ?? 0})`}>
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto text-sm">
              {(clientes ?? []).map((c) => {
                const cli = um(c.clientes);
                return (
                  <li key={c.id} className={`py-1.5 ${c.ativa ? "" : "text-slate-400 line-through"}`}>
                    <Link href={`/clientes/${cli?.id}`} className="hover:underline">{cli?.razao_social}</Link>
                  </li>
                );
              })}
              {!clientes?.length && (
                <li className="py-2 text-slate-400">Nenhum. Use &quot;Aplicar regras&quot; ou vincule pela ficha do cliente.</li>
              )}
            </ul>
          </Cartao>
        </div>
      </div>
    </>
  );
}
