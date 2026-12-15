import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Campo, Cartao, LinkBotao, Selecao, Selo } from "@/components/ui";
import { data as fmtData, documento } from "@/lib/formato";
import { FormCliente } from "../form-cliente";
import { CartaoPedidos } from "@/components/cartao-pedidos";
import { adicionarContato, removerContato, salvarCliente, salvarResponsaveis } from "../actions";
import { ObrigacoesCliente } from "./obrigacoes-cliente";

export const metadata = { title: "Cliente" };

export default async function ClientePage({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const supabase = await createClient();

  const [
    { data: cliente },
    { data: parts },
    { data: marcadas },
    { data: statusComp },
    { data: contatos },
    { data: deptos },
    { data: usuarios },
    { data: resps },
    { data: tarefas },
    { count: obrigacoesAtivas },
  ] = await Promise.all([
    supabase.from("clientes").select("*").eq("id", id).maybeSingle(),
    supabase.from("particularidades").select("id, nome").order("nome"),
    supabase.from("cliente_particularidades").select("particularidade_id").eq("cliente_id", id),
    supabase.from("status_complementares").select("id, nome").order("nome"),
    supabase.from("cliente_contatos").select("*").eq("cliente_id", id).order("nome"),
    supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("cliente_responsaveis").select("departamento_id, usuario_id").eq("cliente_id", id),
    supabase
      .from("tarefas")
      .select("id, numero, assunto, competencia, data_vencimento, estado")
      .eq("cliente_id", id)
      .order("data_vencimento", { ascending: false })
      .limit(10),
    supabase
      .from("cliente_obrigacoes")
      .select("id", { count: "exact", head: true })
      .eq("cliente_id", id)
      .eq("ativa", true),
  ]);
  if (!cliente) notFound();
  const naoConfigurada = !cliente.regime_tributario || !obrigacoesAtivas;

  const respPorDepto = new Map((resps ?? []).map((r) => [r.departamento_id, r.usuario_id]));
  const opUsuarios = (usuarios ?? []).map((u) => [u.id, u.nome] as [string, string]);

  return (
    <>
      <Cabecalho
        titulo={cliente.razao_social}
        subtitulo={`${documento(cliente.tipo_inscricao, cliente.inscricao)}${cliente.apelido ? " · " + cliente.apelido : ""}`}
        acoes={
          <>
            {eu.admin && (
              <LinkBotao href={`/clientes/${id}/configurar`} variante={naoConfigurada ? "primario" : "secundario"}>
                Configurar empresa
              </LinkBotao>
            )}
            <LinkBotao href={`/tarefas?cliente=${id}`} variante="secundario">Tarefas do cliente</LinkBotao>
            <LinkBotao href="/clientes" variante="secundario">Voltar</LinkBotao>
          </>
        }
      />
      <Aviso erro={sp.erro} ok={sp.ok} />
      {eu.admin && naoConfigurada && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            <strong>Configuração pendente.</strong>{" "}
            {!cliente.regime_tributario ? "Esta empresa ainda não tem regime tributário" : "Esta empresa ainda não tem obrigações ativas"}
            , então nenhuma tarefa será gerada para ela.
          </span>
          <LinkBotao href={`/clientes/${id}/configurar`}>Responder as perguntas</LinkBotao>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <ObrigacoesCliente clienteId={id} podeEditar={eu.admin} />
          <FormCliente
            acao={salvarCliente.bind(null, id)}
            cliente={cliente}
            particularidades={parts ?? []}
            marcadas={(marcadas ?? []).map((m) => m.particularidade_id)}
            statusComplementares={statusComp ?? []}
            podeEditar={eu.admin}
          />
        </div>

        <div className="space-y-6">
          <Cartao titulo="Responsáveis por departamento">
            <form action={salvarResponsaveis.bind(null, id)} className="space-y-3">
              <fieldset disabled={!eu.admin} className="space-y-3">
                {(deptos ?? []).map((d) => (
                  <Selecao
                    key={d.id}
                    rotulo={d.nome}
                    name={`resp_${d.id}`}
                    vazio="— sem responsável —"
                    opcoes={opUsuarios}
                    defaultValue={respPorDepto.get(d.id) ?? ""}
                  />
                ))}
              </fieldset>
              {eu.admin && <Botao variante="secundario" className="w-full">Salvar responsáveis</Botao>}
            </form>
          </Cartao>

          <Cartao titulo="Contatos">
            <ul className="mb-4 divide-y divide-slate-100 text-sm">
              {(contatos ?? []).map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-2 py-2">
                  <div>
                    <p className="font-medium">{c.nome}</p>
                    <p className="text-xs text-slate-500">{[c.email, c.telefone, c.whatsapp].filter(Boolean).join(" · ")}</p>
                    {c.categorias?.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.categorias.map((cat: string) => <Selo key={cat}>{cat}</Selo>)}
                      </div>
                    )}
                  </div>
                  <form action={removerContato.bind(null, id, c.id)}>
                    <button className="text-xs text-red-600 hover:underline">Remover</button>
                  </form>
                </li>
              ))}
              {!contatos?.length && <li className="py-2 text-slate-400">Nenhum contato.</li>}
            </ul>
            <form action={adicionarContato.bind(null, id)} className="grid gap-3">
              <Campo rotulo="Nome" name="nome" required />
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="E-mail" name="email" type="email" />
                <Campo rotulo="Telefone" name="telefone" />
              </div>
              <Campo rotulo="Categorias" name="categorias" placeholder="Financeiro, Fiscal, DP" dica="Separe por vírgula" />
              <Botao variante="secundario">Adicionar contato</Botao>
            </form>
          </Cartao>

          <CartaoPedidos clienteId={id} voltar={`/clientes/${id}`} />

          <Cartao titulo="Últimas tarefas">
            <ul className="divide-y divide-slate-100 text-sm">
              {(tarefas ?? []).map((t) => (
                <li key={t.id} className="flex justify-between py-2">
                  <Link href={`/tarefas/${t.id}`} className="hover:underline">{t.assunto}</Link>
                  <span className="text-xs text-slate-500">{fmtData(t.data_vencimento)}</span>
                </li>
              ))}
              {!tarefas?.length && <li className="py-2 text-slate-400">Nenhuma tarefa ainda.</li>}
            </ul>
          </Cartao>
        </div>
      </div>
    </>
  );
}
