import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { AreaTexto, Aviso, Botao, Cabecalho, Campo, Cartao, LinkBotao, Selecao } from "@/components/ui";
import { criarSolicitacao } from "../actions";

export const metadata = { title: "Nova solicitação" };

export default async function NovaTarefaPage({ searchParams }: PageProps<"/tarefas/nova">) {
  const sp = await searchParams;
  await exigirUsuario();
  const supabase = await createClient();
  const [{ data: deptos }, { data: usuarios }, { data: clientes }] = await Promise.all([
    supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("clientes").select("id, razao_social").eq("status", "ativo").order("razao_social").limit(2000),
  ]);
  return (
    <>
      <Cabecalho
        titulo="Nova solicitação"
        subtitulo="Tarefa avulsa (pedido de cliente, demanda interna)"
        acoes={<LinkBotao href="/tarefas" variante="secundario">Voltar</LinkBotao>}
      />
      <Aviso erro={sp.erro} />
      <form action={criarSolicitacao}>
        <Cartao>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Assunto" name="assunto" required className="sm:col-span-2" />
            <Selecao
              rotulo="Cliente"
              name="cliente_id"
              vazio="— interno —"
              opcoes={(clientes ?? []).map((c) => [c.id, c.razao_social] as [string, string])}
            />
            <Selecao
              rotulo="Departamento"
              name="departamento_id"
              required
              vazio="Escolha…"
              opcoes={(deptos ?? []).map((d) => [d.id, d.nome] as [string, string])}
            />
            <Selecao
              rotulo="Responsável"
              name="responsavel_id"
              vazio="— definir depois —"
              opcoes={(usuarios ?? []).map((u) => [u.id, u.nome] as [string, string])}
            />
            <Campo rotulo="Vencimento" name="data_vencimento" type="date" />
            <Campo rotulo="Meta interna" name="data_meta" type="date" />
            <AreaTexto rotulo="Descrição" name="descricao" className="sm:col-span-2" />
          </div>
          <div className="mt-4 flex justify-end">
            <Botao>Criar</Botao>
          </div>
        </Cartao>
      </form>
    </>
  );
}
