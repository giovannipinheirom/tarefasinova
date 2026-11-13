"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { falha, mensagemErro } from "@/lib/acao";
import { texto } from "@/lib/formato";

/** Converte "1:30", "1h30", "90" ou "1,5h" em minutos. */
function minutos(v: string | null): number | null {
  if (!v) return null;
  const s = v.trim().toLowerCase().replace(/\s/g, "");
  let m = s.match(/^(\d+)[:h](\d{1,2})m?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = s.match(/^(\d+(?:[.,]\d+)?)h$/);
  if (m) return Math.round(Number(m[1].replace(",", ".")) * 60);
  m = s.match(/^(\d+)(?:min|m)?$/);
  if (m) return Number(m[1]);
  return null;
}

export async function registrarHoras(tarefaId: string, form: FormData) {
  const eu = await exigirUsuario();
  const caminho = `/tarefas/${tarefaId}`;
  const min = minutos(texto(form, "duracao"));
  if (!min || min <= 0 || min > 24 * 60) falha(caminho, 'Informe o tempo, por exemplo "45", "1:30" ou "2h".');
  const supabase = await createClient();
  const { error } = await supabase.from("apontamentos").insert({
    usuario_id: eu.id,
    tarefa_id: tarefaId,
    categoria_id: texto(form, "categoria_id"),
    data: texto(form, "data") ?? undefined,
    minutos: min,
    descricao: texto(form, "descricao"),
  });
  if (error) falha(caminho, mensagemErro(error));
  revalidatePath(caminho);
}

export async function removerApontamento(tarefaId: string, id: string) {
  await exigirUsuario();
  const supabase = await createClient();
  await supabase.from("apontamentos").delete().eq("id", id);
  revalidatePath(`/tarefas/${tarefaId}`);
}
