import { exigirAdmin } from "@/lib/sessao";
import { Cabecalho, LinkBotao } from "@/components/ui";
import { FormImportar } from "./form-importar";

export const metadata = { title: "Importar clientes" };

export default async function ImportarClientesPage() {
  await exigirAdmin();
  return (
    <>
      <Cabecalho
        titulo="Importar clientes"
        subtitulo="Traga a carteira de uma planilha: confira primeiro, depois importe"
        acoes={<LinkBotao href="/clientes" variante="secundario">Voltar</LinkBotao>}
      />
      <div className="max-w-4xl">
        <FormImportar />
      </div>
    </>
  );
}
