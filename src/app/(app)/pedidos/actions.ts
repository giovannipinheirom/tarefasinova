"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { falha, mensagemErro, sucesso } from "@/lib/acao";
import { texto } from "@/lib/formato";

/** Cria um pedido de documentos (link do portal) para o cliente, opcionalmente ligado a uma tarefa. */
export async function criarPedido(clienteId: string, tarefaId: string | null, voltar: string, form: FormData) {
  const eu = await exigirUsuario();
  const titulo = texto(form, "titulo");
  if (!titulo) falha(voltar, "Informe o que está sendo pedido.");
  const itens = (texto(form, "itens") ?? "")
    .split(/\r?\n/)
    .map((s) => s.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 40);
  const supabase = await createClient();
  const { error } = await supabase.from("portal_links").insert({
    cliente_id: clienteId,
    tarefa_id: tarefaId,
    titulo,
    instrucoes: texto(form, "instrucoes"),
    itens,
    expira_em: texto(form, "expira_em"),
  });
  if (error) falha(voltar, mensagemErro(error));
  if (tarefaId) {
    await supabase.from("tarefa_andamentos").insert({
      tarefa_id: tarefaId,
      tipo: "usuario",
      texto: `Documentos pedidos ao cliente: ${titulo}`,
      usuario_id: eu.id,
    });
    await supabase.from("tarefas").update({ pendencia: `Aguardando cliente: ${titulo}` }).eq("id", tarefaId);
  }
  revalidatePath(voltar);
  sucesso(voltar, "Pedido criado. Envie o link ao cliente pelo WhatsApp ou e-mail.");
}

export async function encerrarPedido(id: string, voltar: string) {
  await exigirUsuario();
  const supabase = await createClient();
  await supabase.from("portal_links").update({ status: "encerrado" }).eq("id", id);
  revalidatePath(voltar);
}

export async function alternarPublicacao(tarefaId: string, publicar: boolean) {
  const eu = await exigirUsuario();
  const supabase = await createClient();
  const { error } = await supabase.from("tarefas").update({ publicada_no_portal: publicar }).eq("id", tarefaId);
  if (error) falha(`/tarefas/${tarefaId}`, mensagemErro(error));
  await supabase.from("tarefa_andamentos").insert({
    tarefa_id: tarefaId,
    tipo: "usuario",
    texto: publicar ? "Publicada no portal do cliente" : "Removida do portal do cliente",
    usuario_id: eu.id,
  });
  revalidatePath(`/tarefas/${tarefaId}`);
}
