import { AreaTexto, Botao, Campo, Cartao, Selecao } from "@/components/ui";
import { REGIMES, STATUS_CLIENTE, TIPOS_INSCRICAO } from "@/lib/dominio";

type Cliente = Record<string, string | number | null>;

export function FormCliente({
  acao,
  cliente,
  particularidades,
  marcadas,
  statusComplementares,
  podeEditar,
}: {
  acao: (f: FormData) => Promise<void>;
  cliente?: Cliente;
  particularidades: { id: string; nome: string }[];
  marcadas: string[];
  statusComplementares: { id: string; nome: string }[];
  podeEditar: boolean;
}) {
  const v = (k: string) => (cliente?.[k] ?? "") as string;
  return (
    <form action={acao} className="space-y-6">
      <fieldset disabled={!podeEditar} className="space-y-6">
        <Cartao titulo="Identificação">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Selecao rotulo="Tipo de inscrição" name="tipo_inscricao" opcoes={TIPOS_INSCRICAO} defaultValue={v("tipo_inscricao") || "CNPJ"} />
            <Campo rotulo="CNPJ / CPF" name="inscricao" defaultValue={v("inscricao")} />
            <Campo rotulo="Razão social / Nome" name="razao_social" defaultValue={v("razao_social")} required className="sm:col-span-2" />
            <Campo rotulo="Apelido" name="apelido" defaultValue={v("apelido")} />
            <Campo rotulo="Código no sistema contábil" name="codigo_sistema" defaultValue={v("codigo_sistema")} />
            <Selecao rotulo="Regime tributário" name="regime_tributario" opcoes={REGIMES} vazio="—" defaultValue={v("regime_tributario")} />
            <Campo rotulo="Tipo de cliente" name="tipo_cliente" defaultValue={v("tipo_cliente")} placeholder="Ex.: Comércio, Serviço" />
            <Selecao rotulo="Status" name="status" opcoes={STATUS_CLIENTE} defaultValue={v("status") || "ativo"} />
            <Selecao
              rotulo="Status complementar"
              name="status_complementar_id"
              vazio="—"
              opcoes={statusComplementares.map((s) => [s.id, s.nome] as [string, string])}
              defaultValue={v("status_complementar_id")}
            />
            <Campo rotulo="Honorário (R$)" name="honorario" inputMode="decimal" defaultValue={v("honorario")} />
            <Campo rotulo="Início do contrato" name="data_inicio" type="date" defaultValue={v("data_inicio")} />
            <Campo rotulo="Fim do contrato" name="data_fim" type="date" defaultValue={v("data_fim")} />
            <Campo rotulo="Abertura / nascimento" name="data_nascimento" type="date" defaultValue={v("data_nascimento")} />
            <Campo rotulo="Responsável legal" name="responsavel_legal_nome" defaultValue={v("responsavel_legal_nome")} />
            <Campo rotulo="CPF do responsável legal" name="responsavel_legal_inscricao" defaultValue={v("responsavel_legal_inscricao")} />
          </div>
        </Cartao>

        <Cartao titulo="Particularidades">
          <p className="mb-3 text-xs text-slate-500">Definem automaticamente quais obrigações valem para este cliente.</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {particularidades.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="particularidades"
                  value={p.id}
                  defaultChecked={marcadas.includes(p.id)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                {p.nome}
              </label>
            ))}
            {!particularidades.length && <span className="text-sm text-slate-400">Nenhuma cadastrada.</span>}
          </div>
        </Cartao>

        <Cartao titulo="Endereço">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <Campo rotulo="CEP" name="cep" defaultValue={v("cep")} />
            <Campo rotulo="Rua" name="rua" defaultValue={v("rua")} className="lg:col-span-3" />
            <Campo rotulo="Número" name="numero" defaultValue={v("numero")} />
            <Campo rotulo="Complemento" name="complemento" defaultValue={v("complemento")} />
            <Campo rotulo="Bairro" name="bairro" defaultValue={v("bairro")} className="lg:col-span-2" />
            <Campo rotulo="Cidade" name="cidade" defaultValue={v("cidade")} className="lg:col-span-3" />
            <Campo rotulo="UF" name="uf" maxLength={2} defaultValue={v("uf")} />
          </div>
          <AreaTexto rotulo="Observações" name="observacoes" defaultValue={v("observacoes")} className="mt-4" />
        </Cartao>
      </fieldset>
      {podeEditar && (
        <div className="flex justify-end">
          <Botao>Salvar cliente</Botao>
        </div>
      )}
    </form>
  );
}
