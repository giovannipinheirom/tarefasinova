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
  revalidatePath("/equipe");
  sucesso(`/equipe/${id}`, "Acesso liberado. Agora marque os departamentos da pessoa.");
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

/** Convite por e-mail (precisa de SUPABASE_SECRET_KEY no servidor). */
export async function convidarUsuario(form: FormData) {
  await exigirAdmin();
  const email = texto(form, "email")?.toLowerCase();
  const nome = texto(form, "nome");
  if (!email || !nome) falha("/equipe", "Informe nome e e-mail.");
  if (!process.env.SUPABASE_SECRET_KEY) {
    falha("/equipe", "Para convidar por e-mail, configure SUPABASE_SECRET_KEY na Vercel. Enquanto isso, peça para a pessoa usar “Criar conta da equipe” no login e libere aqui.");
  }
  const { createClient: criarAdmin } = await import("@supabase/supabase-js");
  const adm = criarAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const supabase = await createClient();
  const { data: cfg } = await supabase.from("configuracoes").select("url_publica").eq("id", 1).maybeSingle();
  const { data, error } = await adm.auth.admin.inviteUserByEmail(email, {
    data: { nome },
    redirectTo: cfg?.url_publica ? `${cfg.url_publica}/login` : undefined,
  });
  if (error) falha("/equipe", mensagemErro(error));
  const id = data.user.id;
  // o gatilho cria o perfil inativo; o convite já libera e vincula aos departamentos marcados
  await supabase.from("usuarios").update({ ativo: true, nome }).eq("id", id);
  const deptos = form.getAll("departamentos").map(String).filter(Boolean);
  if (deptos.length) await supabase.from("usuario_departamentos").insert(deptos.map((d) => ({ usuario_id: id, departamento_id: d })));
  revalidatePath("/equipe");
  sucesso(`/equipe/${id}`, `Convite enviado para ${email}.`);
}
