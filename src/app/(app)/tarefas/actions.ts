"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin, exigirUsuario } from "@/lib/sessao";
import { falha, mensagemErro, sucesso } from "@/lib/acao";
import { marcado, numero, texto } from "@/lib/formato";

export async function gerarTarefas(form: FormData) {
  await exigirAdmin();
  const mes = texto(form, "competencia"); // AAAA-MM
  if (!mes || !/^\d{4}-\d{2}$/.test(mes)) falha("/tarefas", "Escolha a competência.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("gerar_tarefas", { p_competencia: `${mes}-01` });
  if (error) falha("/tarefas", mensagemErro(error));
  revalidatePath("/tarefas");
  revalidatePath("/");
  const [a, m] = mes.split("-");
  sucesso("/tarefas", `${data ?? 0} tarefa(s) gerada(s) para a competência ${m}/${a}.`);
}

export async function criarSolicitacao(form: FormData) {
  const eu = await exigirUsuario();
  const assunto = texto(form, "assunto");
  const departamento_id = texto(form, "departamento_id");
  if (!assunto || !departamento_id) falha("/tarefas/nova", "Informe assunto e departamento.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tarefas")
    .insert({
      tipo: "solicitacao",
      assunto,
      descricao: texto(form, "descricao"),
      departamento_id,
      cliente_id: texto(form, "cliente_id"),
      responsavel_id: texto(form, "responsavel_id"),
      data_vencimento: texto(form, "data_vencimento"),
      data_meta: texto(form, "data_meta") ?? texto(form, "data_vencimento"),
      data_acao: texto(form, "data_acao"),
      status_solicitacao: "solicitado",
      criador_id: eu.id,
    })
    .select("id")
    .single();
  if (error) falha("/tarefas/nova", mensagemErro(error));
  await supabase
    .from("tarefa_andamentos")
    .insert({ tarefa_id: data.id, tipo: "usuario", texto: "Solicitação criada", usuario_id: eu.id });
  revalidatePath("/tarefas");
  redirect(`/tarefas/${data.id}`);
}

async function rpc(caminho: string, fn: string, args: Record<string, unknown>, ok: string) {
  await exigirUsuario();
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) falha(caminho, mensagemErro(error));
  revalidatePath("/tarefas");
  revalidatePath("/");
  sucesso(caminho, ok);
}

export async function concluir(id: string) {
  await rpc(`/tarefas/${id}`, "concluir_tarefa", { p_tarefa: id }, "Tarefa concluída.");
}

export async function finalizar(id: string) {
  await rpc(`/tarefas/${id}`, "finalizar_tarefa", { p_tarefa: id }, "Tarefa finalizada.");
}

export async function reabrir(id: string) {
  await rpc(`/tarefas/${id}`, "reabrir_tarefa", { p_tarefa: id }, "Tarefa reaberta.");
}

export async function dispensar(id: string, form: FormData) {
  await rpc(
    `/tarefas/${id}`,
    "dispensar_tarefa",
    { p_tarefa: id, p_justificativa: texto(form, "justificativa") ?? "" },
    "Tarefa dispensada.",
  );
}

export async function prorrogar(id: string, form: FormData) {
  const nova = texto(form, "novo_vencimento");
  if (!nova) falha(`/tarefas/${id}`, "Informe a nova data.");
  await rpc(
    `/tarefas/${id}`,
    "prorrogar_tarefa",
    { p_tarefa: id, p_novo_vencimento: nova, p_motivo: texto(form, "motivo") ?? "" },
    "Vencimento prorrogado.",
  );
}

export async function comentar(id: string, form: FormData) {
  const eu = await exigirUsuario();
  const t = texto(form, "texto");
  if (!t) return;
  const supabase = await createClient();
  const { error } = await supabase.from("tarefa_andamentos").insert({ tarefa_id: id, tipo: "usuario", texto: t, usuario_id: eu.id });
  if (error) falha(`/tarefas/${id}`, mensagemErro(error));
  revalidatePath(`/tarefas/${id}`);
}

export async function salvarDetalhes(id: string, form: FormData) {
  const eu = await exigirUsuario();
  const caminho = `/tarefas/${id}`;
  const supabase = await createClient();
  const { data: antes } = await supabase.from("tarefas").select("responsavel_id, pendencia, status_solicitacao").eq("id", id).single();
  const novo = {
    responsavel_id: texto(form, "responsavel_id"),
    pendencia: texto(form, "pendencia"),
    status_solicitacao: texto(form, "status_solicitacao") ?? antes?.status_solicitacao ?? null,
  };
  const { error } = await supabase.from("tarefas").update(novo).eq("id", id);
  if (error) falha(caminho, mensagemErro(error));
  const mudancas: string[] = [];
  if (antes?.responsavel_id !== novo.responsavel_id) mudancas.push("responsável alterado");
  if ((antes?.pendencia ?? null) !== novo.pendencia)
    mudancas.push(novo.pendencia ? `pendência: ${novo.pendencia}` : "pendência resolvida");
  if (antes?.status_solicitacao !== novo.status_solicitacao && novo.status_solicitacao)
    mudancas.push(`status: ${novo.status_solicitacao.replace("_", " ")}`);
  if (mudancas.length)
    await supabase
      .from("tarefa_andamentos")
      .insert({ tarefa_id: id, tipo: "usuario", texto: mudancas.join("; "), usuario_id: eu.id });
  sucesso(caminho, "Tarefa atualizada.");
}

export async function marcarAtividade(tarefaId: string, atividadeId: string, form: FormData) {
  const eu = await exigirUsuario();
  const supabase = await createClient();
  const feita = form.get("feita") === "1";
  const { error } = await supabase
    .from("tarefa_atividades")
    .update({
      feita,
      valor_texto: texto(form, "valor_texto"),
      valor_numero: numero(form, "valor_numero"),
      feita_por: feita ? eu.id : null,
      feita_em: feita ? new Date().toISOString() : null,
    })
    .eq("id", atividadeId);
  if (error) falha(`/tarefas/${tarefaId}`, mensagemErro(error));
  revalidatePath(`/tarefas/${tarefaId}`);
}

const ROTULOS_EDICAO: Record<string, string> = {
  assunto: "assunto",
  descricao: "descrição",
  departamento_id: "departamento",
  competencia: "competência",
  data_vencimento: "vencimento",
  data_meta: "meta",
  data_acao: "data em que aparece",
  gera_multa: "gera multa",
  exige_revisao: "exige revisão",
};

/** Edição completa da tarefa (administradores). */
export async function editarTarefa(id: string, form: FormData) {
  const eu = await exigirAdmin();
  const caminho = `/tarefas/${id}`;
  const assunto = texto(form, "assunto");
  const departamento = texto(form, "departamento_id");
  if (!assunto || !departamento) falha(caminho, "Informe assunto e departamento.");
  const comp = texto(form, "competencia");
  const novo = {
    assunto,
    descricao: texto(form, "descricao"),
    departamento_id: departamento,
    competencia: comp ? `${comp.slice(0, 7)}-01` : null,
    data_vencimento: texto(form, "data_vencimento"),
    data_meta: texto(form, "data_meta"),
    data_acao: texto(form, "data_acao"),
    gera_multa: marcado(form, "gera_multa"),
    exige_revisao: marcado(form, "exige_revisao"),
  };
  const supabase = await createClient();
  const { data: antes } = await supabase.from("tarefas").select(Object.keys(novo).join(", ")).eq("id", id).single();
  const { error } = await supabase.from("tarefas").update(novo).eq("id", id);
  if (error) falha(caminho, mensagemErro(error));
  const a = (antes ?? {}) as unknown as Record<string, unknown>;
  const mudou = Object.keys(novo).filter((k) => (a[k] ?? null) !== (novo[k as keyof typeof novo] ?? null));
  if (mudou.length)
    await supabase.from("tarefa_andamentos").insert({
      tarefa_id: id,
      tipo: "usuario",
      texto: `Tarefa editada: ${mudou.map((k) => ROTULOS_EDICAO[k] ?? k).join(", ")}`,
      usuario_id: eu.id,
    });
  revalidatePath("/tarefas");
  sucesso(caminho, mudou.length ? "Tarefa atualizada." : "Nada mudou.");
}

export async function excluirTarefa(id: string, form: FormData) {
  await exigirAdmin();
  if (form.get("confirmar") !== "sim") falha(`/tarefas/${id}`, "Marque a confirmação para excluir.");
  const supabase = await createClient();
  const { error } = await supabase.from("tarefas").delete().eq("id", id);
  if (error) falha(`/tarefas/${id}`, mensagemErro(error));
  revalidatePath("/tarefas");
  redirect(`/tarefas?ok=${encodeURIComponent("Tarefa excluída.")}`);
}
