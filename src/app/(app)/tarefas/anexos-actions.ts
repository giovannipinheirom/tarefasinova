"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { mensagemErro } from "@/lib/acao";

type NovoAnexo = { nome: string; caminho: string; tamanho: number; mime: string; atividadeId?: string | null };

/** Registra um arquivo que o navegador já enviou ao Storage. */
export async function registrarAnexo(tarefaId: string, a: NovoAnexo): Promise<{ erro?: string }> {
  const eu = await exigirUsuario();
  if (!a.caminho.startsWith(`tarefas/${tarefaId}/`)) return { erro: "Caminho de arquivo inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("anexos").insert({
    tarefa_id: tarefaId,
    atividade_id: a.atividadeId || null,
    nome: a.nome.slice(0, 255),
    storage_path: a.caminho,
    tamanho: a.tamanho,
    mime: a.mime || null,
    enviado_por: eu.id,
  });
  if (error) {
    await supabase.storage.from("anexos").remove([a.caminho]);
    return { erro: mensagemErro(error) };
  }
  if (a.atividadeId) {
    await supabase
      .from("tarefa_atividades")
      .update({ arquivo_path: a.caminho, feita: true, feita_por: eu.id, feita_em: new Date().toISOString() })
      .eq("id", a.atividadeId)
      .eq("tarefa_id", tarefaId);
  }
  await supabase
    .from("tarefa_andamentos")
    .insert({ tarefa_id: tarefaId, tipo: "usuario", texto: `Arquivo anexado: ${a.nome}`, usuario_id: eu.id });
  revalidatePath(`/tarefas/${tarefaId}`);
  return {};
}

export async function removerAnexo(tarefaId: string, anexoId: string) {
  const eu = await exigirUsuario();
  const supabase = await createClient();
  const { data: anexo } = await supabase.from("anexos").select("nome, storage_path").eq("id", anexoId).maybeSingle();
  if (!anexo) return;
  await supabase.storage.from("anexos").remove([anexo.storage_path]);
  await supabase.from("anexos").delete().eq("id", anexoId);
  await supabase
    .from("tarefa_atividades")
    .update({ arquivo_path: null })
    .eq("tarefa_id", tarefaId)
    .eq("arquivo_path", anexo.storage_path);
  await supabase
    .from("tarefa_andamentos")
    .insert({ tarefa_id: tarefaId, tipo: "usuario", texto: `Arquivo removido: ${anexo.nome}`, usuario_id: eu.id });
  revalidatePath(`/tarefas/${tarefaId}`);
}
