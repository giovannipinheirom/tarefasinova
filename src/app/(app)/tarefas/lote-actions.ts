"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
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
