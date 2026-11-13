import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { Aviso, Cabecalho, LinkBotao } from "@/components/ui";
import { FormCliente } from "../form-cliente";
import { criarCliente } from "../actions";

export const metadata = { title: "Novo cliente" };

export default async function NovoClientePage({ searchParams }: PageProps<"/clientes/novo">) {
  const sp = await searchParams;
  await exigirAdmin();
  const supabase = await createClient();
  const [{ data: parts }, { data: status }] = await Promise.all([
    supabase.from("particularidades").select("id, nome").order("nome"),
    supabase.from("status_complementares").select("id, nome").order("nome"),
  ]);
  return (
    <>
      <Cabecalho titulo="Novo cliente" acoes={<LinkBotao href="/clientes" variante="secundario">Voltar</LinkBotao>} />
      <Aviso erro={sp.erro} />
      <FormCliente
        acao={criarCliente}
        particularidades={parts ?? []}
        marcadas={[]}
        statusComplementares={status ?? []}
        podeEditar
      />
    </>
  );
}
