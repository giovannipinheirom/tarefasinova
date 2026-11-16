import { corDepartamento } from "@/lib/cores";
import { um } from "@/lib/formato";
import type { ItemDia } from "./linha-tarefa";

export type LinhaItem = {
  id: string;
  assunto: string;
  cliente_id: string | null;
  data_vencimento: string | null;
  data_meta: string | null;
  pendencia: string | null;
  estado: string;
  gera_multa: boolean;
  clientes: { apelido: string | null; razao_social: string } | { apelido: string | null; razao_social: string }[] | null;
  departamentos: { nome: string } | { nome: string }[] | null;
};

export const SELECT_ITEM =
  "id, assunto, cliente_id, data_vencimento, data_meta, pendencia, estado, gera_multa, clientes(apelido, razao_social), departamentos(nome)";

export function paraItem(t: LinhaItem): ItemDia {
  const c = um(t.clientes);
  const d = um(t.departamentos)?.nome ?? "";
  return {
    id: t.id,
    assunto: t.assunto,
    empresa: c?.apelido || c?.razao_social || "Interno",
    cliente_id: t.cliente_id,
    venc: t.data_vencimento,
    meta: t.data_meta,
    pendencia: t.pendencia,
    estado: t.estado,
    depto: d,
    corDepto: corDepartamento(d).ponto,
    multa: t.gera_multa,
  };
}

