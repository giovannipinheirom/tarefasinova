"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin, exigirUsuario } from "@/lib/sessao";
import { mensagemErro } from "@/lib/acao";

export async function atribuirTarefas(ids: string[], usuarioId: string | null): Promise<{ ok: boolean; mensagem: string }> {
  await exigirUsuario();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("tarefas")
    .update({ responsavel_id: usuarioId }, { count: "exact" })
    .in("id", ids.slice(0, 1000));
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  revalidatePath("/tarefas");
  revalidatePath("/meu-dia");
  return { ok: true, mensagem: `${count ?? 0} tarefa(s) ${usuarioId ? "atribuída(s)" : "sem responsável agora"}.` };
}

export async function alterarVencimento(
  ids: string[],
  dataNova: string | null,
  dias: number | null,
  motivo: string,
): Promise<{ ok: boolean; mensagem: string }> {
  await exigirUsuario();
  if (!dataNova && !dias) return { ok: false, mensagem: "Informe a nova data ou quantos dias mover." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("alterar_vencimento_lote", {
    p_ids: ids.slice(0, 1000),
    p_data: dataNova,
    p_dias: dataNova ? null : dias,
    p_motivo: motivo || null,
  });
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  revalidatePath("/tarefas");
  revalidatePath("/meu-dia");
  return { ok: true, mensagem: `Vencimento alterado em ${data ?? 0} tarefa(s) em aberto.` };
}

export async function excluirTarefas(ids: string[]): Promise<{ ok: boolean; mensagem: string }> {
  await exigirAdmin();
  const supabase = await createClient();
  const { error, count } = await supabase.from("tarefas").delete({ count: "exact" }).in("id", ids.slice(0, 1000));
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  revalidatePath("/tarefas");
  revalidatePath("/meu-dia");
  return { ok: true, mensagem: `${count ?? 0} tarefa(s) excluída(s).` };
}
