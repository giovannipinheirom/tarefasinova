import { AreaTexto, Botao, Campo, Cartao, Marcador, Selecao } from "@/components/ui";
import { FREQUENCIAS, REGIMES } from "@/lib/dominio";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export type Obrigacao = {
  nome: string;
  sigla: string | null;
  descricao: string | null;
  departamento_id: string;
  frequencia: string;
  meses_competencia: number[];
  dia_vencimento: number;
  tipo_dia: string;
  meses_apos_competencia: number;
  permite_sabado: boolean;
  permite_domingo: boolean;
  permite_feriado: boolean;
  ajuste_dia_nao_util: string;
  dias_meta_antes: number;
  dias_acao_antes: number;
  gera_multa: boolean;
  exige_revisao: boolean;
  tempo_estimado_min: number | null;
  publicar_no_portal: boolean;
  regimes: string[];
  particularidades_todas: string[];
  particularidades_alguma: string[];
  ativa: boolean;
};

function Grupo({ nome, opcoes, marcados }: { nome: string; opcoes: [string, string][]; marcados: string[] }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {opcoes.map(([v, r]) => (
        <label key={v} className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name={nome} value={v} defaultChecked={marcados.includes(v)} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
          {r}
        </label>
      ))}
    </div>
  );
}

export function FormObrigacao({
  acao,
  o,
  departamentos,
  particularidades,
}: {
  acao: (f: FormData) => Promise<void>;
  o?: Obrigacao;
  departamentos: { id: string; nome: string }[];
  particularidades: { id: string; nome: string }[];
}) {
  const parts = particularidades.map((p) => [p.id, p.nome] as [string, string]);
  return (
    <form action={acao} className="space-y-6">
      {o && <input type="hidden" name="_editando" value="1" />}
      <Cartao titulo="Obrigação">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo rotulo="Nome" name="nome" defaultValue={o?.nome} required className="sm:col-span-2" />
          <Campo rotulo="Sigla" name="sigla" defaultValue={o?.sigla ?? ""} />
          <Selecao
            rotulo="Departamento"
            name="departamento_id"
            required
            vazio="Escolha…"
            defaultValue={o?.departamento_id ?? ""}
            opcoes={departamentos.map((d) => [d.id, d.nome] as [string, string])}
          />
          <Selecao rotulo="Frequência" name="frequencia" opcoes={FREQUENCIAS} defaultValue={o?.frequencia ?? "M"} />
          <Campo rotulo="Tempo estimado (min)" name="tempo_estimado_min" type="number" min={0} defaultValue={o?.tempo_estimado_min ?? ""} />
        </div>
        <div className="mt-4">
          <span className="mb-1 block text-xs font-medium text-slate-600">
            Meses de competência que geram tarefa (deixe vazio para o padrão da frequência)
          </span>
          <Grupo nome="meses_competencia" opcoes={MESES.map((m, i) => [String(i + 1), m])} marcados={(o?.meses_competencia ?? []).map(String)} />
        </div>
        <AreaTexto rotulo="Descrição / orientações" name="descricao" defaultValue={o?.descricao ?? ""} className="mt-4" />
      </Cartao>

      <Cartao titulo="Vencimento">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo rotulo="Dia" name="dia_vencimento" type="number" min={1} max={31} defaultValue={o?.dia_vencimento ?? 20} required />
          <Selecao rotulo="Contagem" name="tipo_dia" opcoes={{ corrido: "Dia do mês", util: "N-ésimo dia útil" }} defaultValue={o?.tipo_dia ?? "corrido"} />
          <Campo
            rotulo="Meses após a competência"
            name="meses_apos_competencia"
            type="number"
            min={0}
            max={15}
            defaultValue={o?.meses_apos_competencia ?? 1}
            dica="0 = mesmo mês; 1 = mês seguinte"
          />
          <Selecao
            rotulo="Se cair em dia não útil"
            name="ajuste_dia_nao_util"
            opcoes={{ antecipar: "Antecipar", postergar: "Postergar" }}
            defaultValue={o?.ajuste_dia_nao_util ?? "antecipar"}
          />
          <Campo rotulo="Meta interna (dias úteis antes)" name="dias_meta_antes" type="number" min={0} defaultValue={o?.dias_meta_antes ?? 2} />
          <Campo rotulo="Aparece no painel (dias antes)" name="dias_acao_antes" type="number" min={0} defaultValue={o?.dias_acao_antes ?? 10} />
        </div>
        <div className="mt-4 flex flex-wrap gap-6">
          <Marcador rotulo="Pode vencer no sábado" name="permite_sabado" defaultChecked={o?.permite_sabado} />
          <Marcador rotulo="Pode vencer no domingo" name="permite_domingo" defaultChecked={o?.permite_domingo} />
          <Marcador rotulo="Pode vencer em feriado" name="permite_feriado" defaultChecked={o?.permite_feriado} />
        </div>
      </Cartao>

      <Cartao titulo="Para quais clientes vale (regras automáticas)">
        <p className="mb-3 text-xs text-slate-500">
          Usadas pelo botão &quot;Aplicar regras&quot;. Sem nenhuma regra, vincule os clientes manualmente.
        </p>
        <div className="space-y-4">
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600">Regimes tributários</span>
            <Grupo nome="regimes" opcoes={Object.entries(REGIMES)} marcados={o?.regimes ?? []} />
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600">Exige TODAS estas particularidades</span>
            <Grupo nome="particularidades_todas" opcoes={parts} marcados={o?.particularidades_todas ?? []} />
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600">Exige ALGUMA destas particularidades</span>
            <Grupo nome="particularidades_alguma" opcoes={parts} marcados={o?.particularidades_alguma ?? []} />
          </div>
        </div>
      </Cartao>

      <Cartao titulo="Opções">
        <div className="flex flex-wrap gap-6">
          <Marcador rotulo="Gera multa se atrasar" name="gera_multa" defaultChecked={o?.gera_multa ?? true} />
          <Marcador rotulo="Exige revisão antes de finalizar" name="exige_revisao" defaultChecked={o?.exige_revisao} />
          <Marcador rotulo="Publicar no portal do cliente" name="publicar_no_portal" defaultChecked={o?.publicar_no_portal} />
          {o && <Marcador rotulo="Ativa" name="ativa" defaultChecked={o.ativa} />}
        </div>
      </Cartao>

      <div className="flex justify-end">
        <Botao>Salvar obrigação</Botao>
      </div>
    </form>
  );
}
