"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { mensagemErro } from "@/lib/acao";

export type ResultadoLote = { ok: boolean; mensagem: string };

function ids(lista: string[]) {
  return [...new Set(lista.filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 2000);
}

export async function concluirLote(lista: string[]): Promise<ResultadoLote> {
  await exigirUsuario();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("concluir_tarefas", { p_ids: ids(lista) });
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  const r = (data as { concluidas: number; puladas: number }[])?.[0] ?? { concluidas: 0, puladas: 0 };
  revalidatePath("/fechamento");
  return {
    ok: true,
    mensagem: `${r.concluidas} tarefa(s) concluída(s)${r.puladas ? ` · ${r.puladas} pulada(s) (já feitas, sem permissão ou com checklist pendente)` : ""}.`,
  };
}

export async function dispensarLote(lista: string[], justificativa: string): Promise<ResultadoLote> {
  await exigirUsuario();
  if (!justificativa.trim()) return { ok: false, mensagem: "Informe a justificativa (ex.: sem movimento)." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dispensar_tarefas", { p_ids: ids(lista), p_justificativa: justificativa.trim() });
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  const r = (data as { dispensadas: number; puladas: number }[])?.[0] ?? { dispensadas: 0, puladas: 0 };
  revalidatePath("/fechamento");
  return {
    ok: true,
    mensagem: `${r.dispensadas} tarefa(s) dispensada(s)${r.puladas ? ` · ${r.puladas} pulada(s) (já resolvidas ou sem permissão de dispensar)` : ""}.`,
  };
}

export async function reabrirLote(lista: string[]): Promise<ResultadoLote> {
  await exigirUsuario();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reabrir_tarefas", { p_ids: ids(lista) });
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  revalidatePath("/fechamento");
  return { ok: true, mensagem: `${data ?? 0} tarefa(s) reaberta(s).` };
}

/* ---------- Blocos do mapa de obrigações ---------- */
export async function criarBloco(departamentoId: string, nome: string): Promise<ResultadoLote & { id?: string }> {
  await exigirUsuario();
  const supabase = await createClient();
  const { count } = await supabase.from("mapa_blocos").select("id", { count: "exact", head: true }).eq("departamento_id", departamentoId);
  const { data, error } = await supabase
    .from("mapa_blocos")
    .insert({ departamento_id: departamentoId, nome: nome.slice(0, 40), ordem: (count ?? 0) + 1 })
    .select("id")
    .single();
  if (error) return { ok: false, mensagem: mensagemErro(error) };
  return { ok: true, mensagem: "Bloco criado.", id: data.id };
}

export async function renomearBloco(id: string, nome: string): Promise<ResultadoLote> {
  await exigirUsuario();
  const supabase = await createClient();
  const { error } = await supabase.from("mapa_blocos").update({ nome: nome.slice(0, 40) }).eq("id", id);
  return error ? { ok: false, mensagem: mensagemErro(error) } : { ok: true, mensagem: "Bloco renomeado." };
}

export async function excluirBloco(id: string): Promise<ResultadoLote> {
  await exigirUsuario();
  const supabase = await createClient();
  const { error } = await supabase.from("mapa_blocos").delete().eq("id", id);
  return error ? { ok: false, mensagem: mensagemErro(error) } : { ok: true, mensagem: "Bloco apagado." };
}

export async function moverParaBloco(departamentoId: string, obrigacaoId: string, blocoId: string | null): Promise<ResultadoLote> {
  await exigirUsuario();
  const supabase = await createClient();
  const { error } = await supabase.rpc("mover_para_bloco", { p_departamento: departamentoId, p_obrigacao: obrigacaoId, p_bloco: blocoId });
  return error ? { ok: false, mensagem: mensagemErro(error) } : { ok: true, mensagem: "Bloco atualizado." };
}
