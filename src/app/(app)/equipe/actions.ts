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
  const caminho = `/equipe/${id}`;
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
