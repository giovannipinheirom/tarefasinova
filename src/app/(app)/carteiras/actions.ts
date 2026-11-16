"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { mensagemErro } from "@/lib/acao";

export async function atribuirCarteira(
  clientes: string[],
  departamentoId: string,
  usuarioId: string | null,
): Promise<{ ok: boolean; mensagem: string }> {
  await exigirAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("atribuir_carteira", {
    p_clientes: clientes.slice(0, 1000),
    p_departamento: departamentoId,
    p_usuario: usuarioId,
  });
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  const r = (data as { empresas: number; tarefas: number }[])?.[0] ?? { empresas: 0, tarefas: 0 };
  revalidatePath("/carteiras");
  revalidatePath("/meu-dia");
  return { ok: true, mensagem: `${r.empresas} empresa(s) movida(s) · ${r.tarefas} tarefa(s) em aberto repassada(s).` };
}
