"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin, exigirUsuario } from "@/lib/sessao";
import { falha, mensagemErro, sucesso } from "@/lib/acao";
import { numero, texto } from "@/lib/formato";

function dadosCliente(form: FormData) {
  const tipo = texto(form, "tipo_inscricao") ?? "CNPJ";
  const insc = texto(form, "inscricao");
  return {
    tipo_inscricao: tipo,
    inscricao: insc && (tipo === "CNPJ" || tipo === "CPF") ? insc.replace(/\D/g, "") : insc,
    razao_social: texto(form, "razao_social"),
    apelido: texto(form, "apelido"),
    codigo_sistema: texto(form, "codigo_sistema"),
    tipo_cliente: texto(form, "tipo_cliente"),
    status: texto(form, "status") ?? "ativo",
    status_complementar_id: texto(form, "status_complementar_id"),
    regime_tributario: texto(form, "regime_tributario"),
    data_inicio: texto(form, "data_inicio"),
    data_fim: texto(form, "data_fim"),
    data_nascimento: texto(form, "data_nascimento"),
    honorario: numero(form, "honorario"),
    responsavel_legal_nome: texto(form, "responsavel_legal_nome"),
    responsavel_legal_inscricao: texto(form, "responsavel_legal_inscricao"),
    cep: texto(form, "cep"),
    rua: texto(form, "rua"),
    numero: texto(form, "numero"),
    complemento: texto(form, "complemento"),
    bairro: texto(form, "bairro"),
    cidade: texto(form, "cidade"),
    uf: texto(form, "uf")?.toUpperCase().slice(0, 2) ?? null,
    observacoes: texto(form, "observacoes"),
  };
}

export async function criarCliente(form: FormData) {
  await exigirAdmin();
  const dados = dadosCliente(form);
  if (!dados.razao_social) falha("/clientes/novo", "Informe a razão social / nome.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("clientes").insert(dados).select("id").single();
  if (error) falha("/clientes/novo", mensagemErro(error));
  await salvarParticularidades(data.id, form);
  revalidatePath("/clientes");
  redirect(`/clientes/${data.id}?ok=${encodeURIComponent("Cliente cadastrado.")}`);
}

export async function salvarCliente(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/clientes/${id}`;
  const dados = dadosCliente(form);
  if (!dados.razao_social) falha(caminho, "Informe a razão social / nome.");
  const supabase = await createClient();
  const { error } = await supabase.from("clientes").update(dados).eq("id", id);
  if (error) falha(caminho, mensagemErro(error));
  await salvarParticularidades(id, form);
  revalidatePath("/clientes");
  sucesso(caminho, "Cliente salvo.");
}

async function salvarParticularidades(clienteId: string, form: FormData) {
  const supabase = await createClient();
  const ids = form.getAll("particularidades").filter((v): v is string => typeof v === "string" && v !== "");
  await supabase.from("cliente_particularidades").delete().eq("cliente_id", clienteId);
  if (ids.length)
    await supabase
      .from("cliente_particularidades")
      .insert(ids.map((particularidade_id) => ({ cliente_id: clienteId, particularidade_id })));
}

export async function salvarResponsaveis(id: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/clientes/${id}`;
  const supabase = await createClient();
  const { data: deptos } = await supabase.from("departamentos").select("id");
  const linhas = (deptos ?? [])
    .map((d) => ({ cliente_id: id, departamento_id: d.id, usuario_id: texto(form, `resp_${d.id}`) }))
    .filter((l): l is { cliente_id: string; departamento_id: string; usuario_id: string } => !!l.usuario_id);
  await supabase.from("cliente_responsaveis").delete().eq("cliente_id", id);
  if (linhas.length) {
    const { error } = await supabase.from("cliente_responsaveis").insert(linhas);
    if (error) falha(caminho, mensagemErro(error));
  }
  sucesso(caminho, "Responsáveis salvos.");
}

export async function adicionarContato(id: string, form: FormData) {
  await exigirUsuario();
  const caminho = `/clientes/${id}`;
  const nome = texto(form, "nome");
  if (!nome) falha(caminho, "Informe o nome do contato.");
  const supabase = await createClient();
  const categorias = (texto(form, "categorias") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const { error } = await supabase.from("cliente_contatos").insert({
    cliente_id: id,
    nome,
    email: texto(form, "email"),
    telefone: texto(form, "telefone"),
    whatsapp: texto(form, "whatsapp"),
    categorias,
  });
  if (error) falha(caminho, mensagemErro(error));
  sucesso(caminho, "Contato adicionado.");
}

export async function removerContato(clienteId: string, contatoId: string) {
  await exigirUsuario();
  const supabase = await createClient();
  await supabase.from("cliente_contatos").delete().eq("id", contatoId);
  revalidatePath(`/clientes/${clienteId}`);
}

export async function vincularObrigacao(clienteId: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/clientes/${clienteId}`;
  const obrigacao_id = texto(form, "obrigacao_id");
  if (!obrigacao_id) falha(caminho, "Escolha a obrigação.");
  const supabase = await createClient();
  const { error } = await supabase.from("cliente_obrigacoes").insert({
    cliente_id: clienteId,
    obrigacao_id,
    responsavel_exclusivo_id: texto(form, "responsavel_exclusivo_id"),
  });
  if (error) falha(caminho, mensagemErro(error));
  sucesso(caminho, "Obrigação vinculada.");
}

export async function alternarVinculo(clienteId: string, vinculoId: string, ativa: boolean) {
  await exigirAdmin();
  const supabase = await createClient();
  await supabase.from("cliente_obrigacoes").update({ ativa }).eq("id", vinculoId);
  revalidatePath(`/clientes/${clienteId}`);
}

export async function removerVinculo(clienteId: string, vinculoId: string) {
  await exigirAdmin();
  const supabase = await createClient();
  await supabase.from("cliente_obrigacoes").delete().eq("id", vinculoId);
  revalidatePath(`/clientes/${clienteId}`);
}
