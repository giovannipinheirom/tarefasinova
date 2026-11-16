"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { falha, mensagemErro, sucesso } from "@/lib/acao";
import { marcado, numero, texto } from "@/lib/formato";

function lista(f: FormData, nome: string): string[] {
  return f.getAll(nome).filter((v): v is string => typeof v === "string" && v !== "");
}

function dadosObrigacao(f: FormData) {
  return {
    nome: texto(f, "nome"),
    sigla: texto(f, "sigla"),
    descricao: texto(f, "descricao"),
    departamento_id: texto(f, "departamento_id"),
    frequencia: texto(f, "frequencia") ?? "M",
    meses_competencia: lista(f, "meses_competencia").map(Number),
    dia_vencimento: numero(f, "dia_vencimento") ?? 20,
    tipo_dia: texto(f, "tipo_dia") ?? "corrido",
    meses_apos_competencia: numero(f, "meses_apos_competencia") ?? 1,
    permite_sabado: marcado(f, "permite_sabado"),
    permite_domingo: marcado(f, "permite_domingo"),
    permite_feriado: marcado(f, "permite_feriado"),
    ajuste_dia_nao_util: texto(f, "ajuste_dia_nao_util") ?? "antecipar",
    dias_meta_antes: numero(f, "dias_meta_antes") ?? 0,
    dias_acao_antes: numero(f, "dias_acao_antes") ?? 0,
    gera_multa: marcado(f, "gera_multa"),
    exige_revisao: marcado(f, "exige_revisao"),
    tempo_estimado_min: numero(f, "tempo_estimado_min"),
    publicar_no_portal: marcado(f, "publicar_no_portal"),
    regimes: lista(f, "regimes"),
    particularidades_todas: lista(f, "particularidades_todas"),
    particularidades_alguma: lista(f, "particularidades_alguma"),
    // o formulário de edição envia "_editando"; na criação a obrigação nasce ativa
    ativa: f.get("_editando") ? marcado(f, "ativa") : true,
  };
}

export async function criarObrigacao(form: FormData) {
  await exigirAdmin();
  const d = dadosObrigacao(form);
  if (!d.nome || !d.departamento_id) falha("/obrigacoes/nova", "Informe nome e departamento.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("obrigacoes").insert(d).select("id").single();
  if (error) falha("/obrigacoes/nova", mensagemErro(error));
  revalidatePath("/obrigacoes");
  redirect(`/obrigacoes/${data.id}?ok=${encodeURIComponent("Obrigação criada. Agora monte o checklist.")}`);
}

export async function salvarObrigacao(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/obrigacoes/${id}`;
  const d = dadosObrigacao(form);
  if (!d.nome || !d.departamento_id) falha(caminho, "Informe nome e departamento.");
  const supabase = await createClient();
  const { error } = await supabase.from("obrigacoes").update(d).eq("id", id);
  if (error) falha(caminho, mensagemErro(error));
  revalidatePath("/obrigacoes");
  sucesso(caminho, "Obrigação salva.");
}

export async function adicionarAtividade(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/obrigacoes/${id}`;
  const titulo = texto(form, "titulo");
  if (!titulo) falha(caminho, "Informe o título da atividade.");
  const supabase = await createClient();
  const { count } = await supabase
    .from("obrigacao_atividades")
    .select("id", { count: "exact", head: true })
    .eq("obrigacao_id", id);
  const { error } = await supabase.from("obrigacao_atividades").insert({
    obrigacao_id: id,
    titulo,
    tipo: texto(form, "tipo") ?? "C",
    obrigatoria: marcado(form, "obrigatoria"),
    ordem: (count ?? 0) + 1,
  });
  if (error) falha(caminho, mensagemErro(error));
  revalidatePath(caminho);
}

export async function removerAtividade(obrigacaoId: string, atividadeId: string) {
  await exigirAdmin();
  const supabase = await createClient();
  await supabase.from("obrigacao_atividades").delete().eq("id", atividadeId);
  revalidatePath(`/obrigacoes/${obrigacaoId}`);
}

export async function aplicarRegras() {
  await exigirAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("aplicar_regras_obrigacoes");
  if (error) falha("/obrigacoes", mensagemErro(error));
  revalidatePath("/obrigacoes");
  sucesso("/obrigacoes", `${data ?? 0} vínculo(s) cliente × obrigação criados pelas regras.`);
}

/** Tela de conferência: salva a regra de vencimento e (opcionalmente) marca como conferida. */
export async function salvarRegraConferencia(id: string, voltar: string, form: FormData) {
  const eu = await exigirAdmin();
  const supabase = await createClient();
  const conferir = form.get("_conferir") === "1";
  const { error } = await supabase
    .from("obrigacoes")
    .update({
      dia_vencimento: numero(form, "dia_vencimento") ?? 20,
      tipo_dia: texto(form, "tipo_dia") ?? "corrido",
      meses_apos_competencia: numero(form, "meses_apos_competencia") ?? 1,
      ajuste_dia_nao_util: texto(form, "ajuste_dia_nao_util") ?? "antecipar",
      dias_meta_antes: numero(form, "dias_meta_antes") ?? 0,
      dias_acao_antes: numero(form, "dias_acao_antes") ?? 0,
      gera_multa: marcado(form, "gera_multa"),
      ...(conferir ? { conferida_em: new Date().toISOString(), conferida_por: eu.id } : {}),
    })
    .eq("id", id);
  if (error) falha(voltar, mensagemErro(error));
  revalidatePath("/obrigacoes/conferencia");
  redirect(`${voltar}${voltar.includes("?") ? "&" : "?"}ok=${encodeURIComponent(conferir ? "Regra salva e marcada como conferida." : "Regra salva.")}#o-${id}`);
}

export async function desmarcarConferida(id: string, voltar: string) {
  await exigirAdmin();
  const supabase = await createClient();
  await supabase.from("obrigacoes").update({ conferida_em: null, conferida_por: null }).eq("id", id);
  revalidatePath("/obrigacoes/conferencia");
  redirect(`${voltar}#o-${id}`);
}

/** Atualiza as tarefas em aberto desta obrigação com a regra, nome e checklist atuais. */
export async function aplicarNasTarefas(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/obrigacoes/${id}`;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("aplicar_obrigacao_tarefas", {
    p_obrigacao: id,
    p_datas: marcado(form, "datas"),
    p_nome: marcado(form, "nome"),
    p_checklist: marcado(form, "checklist"),
    p_manter_prorrogadas: marcado(form, "manter_prorrogadas"),
  });
  if (error) falha(caminho, mensagemErro(error));
  const r = (Array.isArray(data) ? data[0] : data) as { tarefas: number; atividades: number } | null;
  revalidatePath("/tarefas");
  sucesso(caminho, `${r?.tarefas ?? 0} tarefa(s) em aberto atualizada(s)${r?.atividades ? `, ${r.atividades} item(ns) de checklist adicionados` : ""}.`);
}

/** Gera as tarefas desta obrigação numa competência (para todas as empresas vinculadas). */
export async function gerarDaObrigacao(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/obrigacoes/${id}`;
  const comp = texto(form, "competencia");
  if (!comp) falha(caminho, "Informe a competência.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("gerar_tarefas_obrigacao", { p_obrigacao: id, p_competencia: `${comp.slice(0, 7)}-01`, p_clientes: null });
  if (error) falha(caminho, mensagemErro(error));
  revalidatePath("/tarefas");
  sucesso(caminho, data ? `${data} tarefa(s) gerada(s).` : "Nenhuma tarefa nova (já existiam ou a obrigação não vale nessa competência).");
}

/** Vincula empresas à obrigação e, se pedido, já gera as tarefas da competência. */
export async function vincularEmpresas(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/obrigacoes/${id}`;
  const clientes = lista(form, "clientes");
  if (!clientes.length) falha(caminho, "Marque ao menos uma empresa.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("cliente_obrigacoes")
    .upsert(clientes.map((c) => ({ cliente_id: c, obrigacao_id: id, ativa: true })), { onConflict: "cliente_id,obrigacao_id" });
  if (error) falha(caminho, mensagemErro(error));
  let geradas = 0;
  const comp = texto(form, "competencia");
  if (comp) {
    const g = await supabase.rpc("gerar_tarefas_obrigacao", { p_obrigacao: id, p_competencia: `${comp.slice(0, 7)}-01`, p_clientes: clientes });
    if (g.error) falha(caminho, mensagemErro(g.error));
    geradas = g.data ?? 0;
  }
  revalidatePath(caminho);
  revalidatePath("/tarefas");
  sucesso(caminho, `${clientes.length} empresa(s) vinculada(s)${comp ? ` e ${geradas} tarefa(s) gerada(s)` : ""}.`);
}

export async function alternarVinculo(obrigacaoId: string, vinculoId: string, ativa: boolean) {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("cliente_obrigacoes").update({ ativa }).eq("id", vinculoId);
  if (error) falha(`/obrigacoes/${obrigacaoId}`, mensagemErro(error));
  revalidatePath(`/obrigacoes/${obrigacaoId}`);
}

export async function removerVinculo(obrigacaoId: string, vinculoId: string) {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("cliente_obrigacoes").delete().eq("id", vinculoId);
  if (error) falha(`/obrigacoes/${obrigacaoId}`, mensagemErro(error));
  revalidatePath(`/obrigacoes/${obrigacaoId}`);
  sucesso(`/obrigacoes/${obrigacaoId}`, "Empresa desvinculada. As tarefas já geradas continuam; exclua-as em Tarefas se precisar.");
}

export async function moverAtividade(obrigacaoId: string, atividadeId: string, direcao: -1 | 1) {
  await exigirAdmin();
  const supabase = await createClient();
  const { data: todas } = await supabase.from("obrigacao_atividades").select("id, ordem").eq("obrigacao_id", obrigacaoId).order("ordem");
  const l = [...(todas ?? [])];
  const i = l.findIndex((a) => a.id === atividadeId);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]];
  await Promise.all(l.map((a, k) => supabase.from("obrigacao_atividades").update({ ordem: k + 1 }).eq("id", a.id)));
  revalidatePath(`/obrigacoes/${obrigacaoId}`);
}

/** Apaga a obrigação e todas as tarefas dela (some do mapa de obrigações). */
export async function excluirObrigacao(id: string, form: FormData) {
  await exigirAdmin();
  if (form.get("confirmar") !== "sim") falha(`/obrigacoes/${id}`, "Marque a confirmação para apagar a obrigação.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("excluir_obrigacao", { p_obrigacao: id });
  if (error) falha(`/obrigacoes/${id}`, mensagemErro(error));
  revalidatePath("/obrigacoes");
  revalidatePath("/fechamento");
  revalidatePath("/tarefas");
  redirect(`/obrigacoes?ok=${encodeURIComponent(`Obrigação apagada, junto com ${data ?? 0} tarefa(s).`)}`);
}
