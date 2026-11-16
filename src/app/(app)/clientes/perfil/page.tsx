import { exigirAdmin } from "@/lib/sessao";
import { Cabecalho, Cartao, LinkBotao } from "@/components/ui";
import { FormPerfil } from "./form-perfil";

export const metadata = { title: "Perfil das empresas em lote" };

export default async function PerfilLotePage() {
  await exigirAdmin();
  return (
    <>
      <Cabecalho
        titulo="Perfil das empresas em lote"
        subtitulo="Configure regime, particularidades e responsáveis de muitas empresas por planilha"
        acoes={<LinkBotao href="/clientes" variante="secundario">Voltar</LinkBotao>}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="1. Baixe a planilha">
          <p className="mb-3 text-sm text-slate-600">
            A planilha já vem com todas as empresas e o perfil atual de cada uma: regime, tipo, status, uma coluna por particularidade (marque
            com X) e o responsável de cada departamento (e-mail). Edite só o que quiser mudar.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              download
              href="/clientes/perfil/modelo"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Baixar planilha (empresas ativas)
            </a>
            <a download href="/clientes/perfil/modelo?todos=1" className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
              Baixar com todas as empresas
            </a>
          </div>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-slate-500">
            <li>Não altere a coluna ID: é como o sistema reconhece cada empresa.</li>
            <li>Célula vazia em regime, tipo, status ou responsável = não muda. Escreva “-” no responsável para tirá-lo.</li>
            <li>Particularidade sem X = a empresa deixa de ter aquela particularidade.</li>
            <li>A aba “Como preencher” e a aba “Listas” (regimes, status e e-mails da equipe) ajudam no preenchimento.</li>
          </ul>
        </Cartao>
        <Cartao titulo="2. Envie a planilha preenchida">
          <FormPerfil />
        </Cartao>
      </div>
    </>
  );
}
