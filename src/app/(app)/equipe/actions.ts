"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { falha, mensagemErro, sucesso } from "@/lib/acao";
import { marcado, texto } from "@/lib/formato";
import { PERMISSOES_DEPTO } from "@/lib/dominio";

export async function criarDepartamento(form: FormData) {
  await exigirAdmin();
  const nome = texto(form, "nome");
  if (!nome) falha("/equipe", "Informe o nome do departamento.");
  const supabase = await createClient();
  const { error } = await supabase.from("departamentos").insert({ nome, supervisor_id: texto(form, "supervisor_id") });
  if (error) falha("/equipe", mensagemErro(error));
  revalidatePath("/equipe");
  sucesso("/equipe", "Departamento criado.");
}

export async function alternarDepartamento(id: string, ativo: boolean) {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("departamentos").update({ ativo }).eq("id", id);
  if (error) falha("/equipe", mensagemErro(error));
  revalidatePath("/equipe");
}

export async function criarCargo(form: FormData) {
  await exigirAdmin();
  const nome = texto(form, "nome");
  if (!nome) falha("/equipe", "Informe o nome do cargo.");
  const supabase = await createClient();
  const { error } = await supabase.from("cargos").insert({
    nome,
    inicio_expediente: texto(form, "inicio_expediente"),
    fim_expediente: texto(form, "fim_expediente"),
    pode_acessar_sabado: marcado(form, "pode_acessar_sabado"),
    pode_acessar_domingo: marcado(form, "pode_acessar_domingo"),
  });
  if (error) falha("/equipe", mensagemErro(error));
  revalidatePath("/equipe");
  sucesso("/equipe", "Cargo criado.");
}

export async function salvarUsuario(id: string, form: FormData) {
  const eu = await exigirAdmin();
  const caminho = `/equipe/${id}?aba=cadastro`;
  const nome = texto(form, "nome");
  if (!nome) falha(caminho, "Informe o nome.");
  const admin = marcado(form, "admin");
  const ativo = marcado(form, "ativo");
  if (id === eu.id && (!admin || !ativo)) falha(caminho, "Você não pode remover o próprio acesso de administrador.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("usuarios")
    .update({
      nome,
      apelido: texto(form, "apelido"),
      telefone: texto(form, "telefone"),
      nascimento: texto(form, "nascimento"),
      cargo_id: texto(form, "cargo_id"),
      supervisor_id: texto(form, "supervisor_id"),
      admin,
      ativo,
      receber_resumo: marcado(form, "receber_resumo"),
    })
    .eq("id", id);
  if (error) falha(caminho, mensagemErro(error));

  // departamentos e permissões
  const { data: deptos } = await supabase.from("departamentos").select("id");
  const linhas = (deptos ?? [])
    .filter((d) => marcado(form, `depto_${d.id}`))
    .map((d) => ({
      usuario_id: id,
      departamento_id: d.id,
      ...Object.fromEntries(PERMISSOES_DEPTO.map(([p]) => [p, marcado(form, `${p}_${d.id}`)])),
    }));
  const del = await supabase.from("usuario_departamentos").delete().eq("usuario_id", id);
  if (del.error) falha(caminho, mensagemErro(del.error));
  if (linhas.length) {
    const ins = await supabase.from("usuario_departamentos").insert(linhas);
    if (ins.error) falha(caminho, mensagemErro(ins.error));
  }
  revalidatePath("/equipe");
  sucesso(caminho, "Usuário salvo.");
}

export async function definirSupervisor(departamentoId: string, form: FormData) {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("departamentos")
    .update({ supervisor_id: texto(form, "supervisor_id") })
    .eq("id", departamentoId);
  if (error) falha("/equipe", mensagemErro(error));
  revalidatePath("/equipe");
  sucesso("/equipe", "Supervisor atualizado.");
}

export async function liberarUsuario(id: string) {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("usuarios").update({ ativo: true }).eq("id", id);
  if (error) falha("/equipe", mensagemErro(error));
  // garante que o e-mail esteja confirmado (senão o login é recusado)
  await supabase.rpc("admin_definir_acesso", { p_usuario: id });
  revalidatePath("/equipe");
  sucesso(`/equipe/${id}?aba=cadastro`, "Acesso liberado. Agora marque os departamentos da pessoa.");
}

/** Repassa tarefas em aberto (e a carteira) de uma pessoa para outra. */
export async function repassarUsuario(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/equipe/${id}`;
  const para = texto(form, "para");
  if (!para) falha(caminho, "Escolha para quem repassar.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("repassar_usuario", {
    p_de: id,
    p_para: para === "__sem" ? null : para,
    p_departamento: texto(form, "departamento_id"),
    p_carteira: marcado(form, "carteira"),
  });
  if (error) falha(caminho, mensagemErro(error));
  const r = (Array.isArray(data) ? data[0] : data) as { tarefas: number; empresas: number } | null;
  revalidatePath("/equipe");
  revalidatePath("/meu-dia");
  sucesso(caminho, `${r?.tarefas ?? 0} tarefa(s) e ${r?.empresas ?? 0} empresa(s) repassadas.`);
}

/** Cria a conta com e-mail e senha provisória; a pessoa troca a senha no primeiro acesso. */
export async function criarAcesso(form: FormData) {
  await exigirAdmin();
  const nome = texto(form, "nome");
  const email = texto(form, "email");
  const senha = texto(form, "senha");
  if (!nome || !email || !senha) falha("/equipe", "Informe nome, e-mail e senha provisória.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_criar_usuario", {
    p_email: email,
    p_nome: nome,
    p_senha: senha,
    p_departamentos: form.getAll("departamentos").map(String).filter(Boolean),
    p_admin: marcado(form, "admin"),
  });
  if (error) falha("/equipe", mensagemErro(error));
  revalidatePath("/equipe");
  sucesso(`/equipe/${data}?aba=cadastro`, `Acesso criado para ${email}. Passe a senha provisória para a pessoa: ela vai trocar no primeiro acesso.`);
}

/** Troca o e-mail e/ou define uma nova senha provisória. */
export async function definirAcesso(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/equipe/${id}?aba=cadastro`;
  const email = texto(form, "email");
  const senha = texto(form, "senha");
  if (!email && !senha) falha(caminho, "Informe um novo e-mail ou uma nova senha.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_definir_acesso", { p_usuario: id, p_email: email, p_senha: senha });
  if (error) falha(caminho, mensagemErro(error));
  revalidatePath("/equipe");
  sucesso(
    caminho,
    [email && "E-mail de acesso atualizado.", senha && "Nova senha provisória definida: a pessoa vai trocar no próximo acesso."].filter(Boolean).join(" "),
  );
}
