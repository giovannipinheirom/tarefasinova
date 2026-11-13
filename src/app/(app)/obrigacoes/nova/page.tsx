import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { Aviso, Cabecalho, LinkBotao } from "@/components/ui";
import { FormObrigacao } from "../form-obrigacao";
import { criarObrigacao } from "../actions";

export const metadata = { title: "Nova obrigação" };

export default async function NovaObrigacaoPage({ searchParams }: PageProps<"/obrigacoes/nova">) {
  const sp = await searchParams;
  await exigirAdmin();
  const supabase = await createClient();
  const [{ data: deptos }, { data: parts }] = await Promise.all([
    supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("particularidades").select("id, nome").order("nome"),
  ]);
  return (
    <>
      <Cabecalho titulo="Nova obrigação" acoes={<LinkBotao href="/obrigacoes" variante="secundario">Voltar</LinkBotao>} />
      <Aviso erro={sp.erro} />
      <FormObrigacao acao={criarObrigacao} departamentos={deptos ?? []} particularidades={parts ?? []} />
    </>
  );
}
