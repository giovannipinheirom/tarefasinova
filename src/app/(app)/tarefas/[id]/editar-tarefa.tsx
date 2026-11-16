import { createClient } from "@/lib/supabase/server";
import { AreaTexto, Botao, Campo, Cartao, Marcador, Selecao } from "@/components/ui";
import { editarTarefa, excluirTarefa } from "../actions";

type TarefaEditavel = {
  id: string;
  assunto: string;
  descricao: string | null;
  departamento_id: string;
  competencia: string | null;
  data_vencimento: string | null;
  data_meta: string | null;
  data_acao: string | null;
  gera_multa: boolean;
  exige_revisao: boolean;
  obrigacao_id: string | null;
};

/** Cartão de edição completa da tarefa (só administradores). */
export async function EditarTarefa({ t }: { t: TarefaEditavel }) {
  const supabase = await createClient();
  const { data: deptos } = await supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome");

  return (
    <Cartao titulo="Editar tarefa">
      <details>
        <summary className="cursor-pointer text-sm text-indigo-700 hover:underline">Alterar assunto, datas, departamento…</summary>
        <form action={editarTarefa.bind(null, t.id)} className="mt-3 space-y-3">
          <Campo rotulo="Assunto" name="assunto" defaultValue={t.assunto} required />
          <AreaTexto rotulo="Descrição" name="descricao" defaultValue={t.descricao ?? ""} rows={2} />
          <Selecao
            rotulo="Departamento"
            name="departamento_id"
            defaultValue={t.departamento_id}
            opcoes={(deptos ?? []).map((d) => [d.id, d.nome] as [string, string])}
          />
          <Campo rotulo="Competência" name="competencia" type="month" defaultValue={t.competencia?.slice(0, 7) ?? ""} />
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Vencimento" name="data_vencimento" type="date" defaultValue={t.data_vencimento ?? ""} />
            <Campo rotulo="Meta" name="data_meta" type="date" defaultValue={t.data_meta ?? ""} />
          </div>
          <Campo rotulo="Aparece a partir de" name="data_acao" type="date" defaultValue={t.data_acao ?? ""} />
          <div className="flex flex-wrap gap-4">
            <Marcador rotulo="Gera multa" name="gera_multa" defaultChecked={t.gera_multa} />
            <Marcador rotulo="Exige revisão" name="exige_revisao" defaultChecked={t.exige_revisao} />
          </div>
          {t.obrigacao_id && (
            <p className="text-xs text-slate-500">
              Para mudar todas as tarefas desta obrigação de uma vez, edite a obrigação e use “Aplicar às tarefas em aberto”.
            </p>
          )}
          <Botao variante="secundario" className="w-full">Salvar alterações</Botao>
        </form>
        <form action={excluirTarefa.bind(null, t.id)} className="mt-4 space-y-2 border-t border-slate-100 pt-3">
          <Marcador rotulo="Confirmo que quero excluir esta tarefa (não dá para desfazer)" name="confirmar" value="sim" />
          <Botao variante="perigo" className="w-full">Excluir tarefa</Botao>
        </form>
      </details>
    </Cartao>
  );
}
