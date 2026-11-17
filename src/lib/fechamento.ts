import type { SupabaseClient } from "@supabase/supabase-js";

export type TarefaFechamento = {
  id: string;
  cliente_id: string | null;
  obrigacao_id: string | null;
  assunto: string;
  estado: string;
  data_vencimento: string | null;
  pendencia: string | null;
  responsavel_id: string | null;
  clientes:
    | { apelido: string | null; razao_social: string; regime_tributario: string | null }
    | { apelido: string | null; razao_social: string; regime_tributario: string | null }[]
    | null;
  obrigacoes: { nome: string; sigla: string | null } | { nome: string; sigla: string | null }[] | null;
};

/** Todas as tarefas de uma competência e departamento (pagina de 1000 em 1000, limite do Supabase). */
export async function tarefasDaCompetencia(supabase: SupabaseClient, competencia: string, departamentoId: string) {
  const todas: TarefaFechamento[] = [];
  for (let de = 0; de < 20000; de += 1000) {
    const { data, error } = await supabase
      .from("tarefas")
      .select("id, cliente_id, obrigacao_id, assunto, estado, data_vencimento, pendencia, responsavel_id, clientes(apelido, razao_social, regime_tributario), obrigacoes(nome, sigla)")
      .eq("competencia", competencia)
      .eq("departamento_id", departamentoId)
      .order("id")
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    todas.push(...((data ?? []) as TarefaFechamento[]));
    if (!data || data.length < 1000) break;
  }
  return todas;
}

export const FEITA = new Set(["concluida", "finalizada", "dispensada"]);

/** "AAAA-MM" → "AAAA-MM-01"; deslocamento em meses. */
export function mesISO(mes: string, delta = 0) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
