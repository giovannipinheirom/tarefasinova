"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { mensagemErro } from "@/lib/acao";

export type Retorno = { ok: boolean; mensagem?: string };

function atualizar() {
  revalidatePath("/meu-dia");
  revalidatePath("/");
}

export async function concluirUma(id: string): Promise<Retorno> {
  await exigirUsuario();
  const supabase = await createClient();
  const { error } = await supabase.rpc("concluir_tarefa", { p_tarefa: id });
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  atualizar();
  return { ok: true };
}

export async function definirPendencia(id: string, texto: string): Promise<Retorno> {
  const eu = await exigirUsuario();
  const supabase = await createClient();
  const valor = texto.trim() || null;
  const { error } = await supabase.from("tarefas").update({ pendencia: valor }).eq("id", id);
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  await supabase
    .from("tarefa_andamentos")
    .insert({ tarefa_id: id, tipo: "usuario", texto: valor ? `Pendência: ${valor}` : "Pendência resolvida", usuario_id: eu.id });
  atualizar();
  return { ok: true };
}

export async function pegarParaMim(ids: string[]): Promise<Retorno> {
  const eu = await exigirUsuario();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("tarefas")
    .update({ responsavel_id: eu.id }, { count: "exact" })
    .in("id", ids.slice(0, 500))
    .is("responsavel_id", null);
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  atualizar();
  return { ok: true, mensagem: `${count ?? 0} tarefa(s) agora são suas.` };
}
