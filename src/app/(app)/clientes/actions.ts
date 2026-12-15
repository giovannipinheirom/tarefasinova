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
  const regras = await aplicarRegras(data.id);
  revalidatePath("/clientes");
  redirect(`/clientes/${data.id}/configurar?ok=${encodeURIComponent(`Cliente cadastrado.${regras} Agora responda as perguntas para ligar as obrigações.`)}`);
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
  const regras = await aplicarRegras(id);
  revalidatePath("/clientes");
  sucesso(caminho, `Cliente salvo.${regras}`);
}

/** Reaplica as regras das obrigações ao perfil da empresa e devolve um resumo para a mensagem. */
async function aplicarRegras(clienteId: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("sincronizar_obrigacoes_clientes", { p_clientes: [clienteId] });
  const r = (Array.isArray(data) ? data[0] : data) as { vinculados: number; pausados: number } | null;
  if (!r || (!r.vinculados && !r.pausados)) return "";
  return ` Pelo perfil: ${r.vinculados} obrigação(ões) vinculada(s) e ${r.pausados} pausada(s).`;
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
  const [{ data: deptos }, { data: atuais }] = await Promise.all([
    supabase.from("departamentos").select("id"),
    supabase.from("cliente_responsaveis").select("departamento_id, usuario_id").eq("cliente_id", id),
  ]);
  const antes = new Map((atuais ?? []).map((r) => [r.departamento_id, r.usuario_id]));
  let tarefas = 0;
  // mesma regra da tela Carteiras: quem assume a empresa assume as tarefas em aberto do departamento
  for (const d of deptos ?? []) {
    const novo = texto(form, `resp_${d.id}`);
    if ((antes.get(d.id) ?? null) === novo) continue;
    const { data, error } = await supabase.rpc("atribuir_carteira", { p_clientes: [id], p_departamento: d.id, p_usuario: novo });
    if (error) falha(caminho, mensagemErro(error));
    const r = (Array.isArray(data) ? data[0] : data) as { tarefas: number } | null;
    tarefas += r?.tarefas ?? 0;
  }
  revalidatePath("/carteiras");
  sucesso(caminho, `Responsáveis salvos${tarefas ? ` e ${tarefas} tarefa(s) em aberto repassadas` : ""}.`);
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

/** Salva a matriz de obrigações do cliente (só as obrigações exibidas no formulário). */
export async function salvarObrigacoesCliente(clienteId: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/clientes/${clienteId}`;
  const exibidas = form.getAll("obr").filter((v): v is string => typeof v === "string");
  const supabase = await createClient();
  const marcadas = exibidas.filter((o) => form.get(`on_${o}`) === "on");
  const desmarcadas = exibidas.filter((o) => form.get(`on_${o}`) !== "on");
  if (marcadas.length) {
    const { error } = await supabase.from("cliente_obrigacoes").upsert(
      marcadas.map((o) => ({
        cliente_id: clienteId,
        obrigacao_id: o,
        ativa: true,
        responsavel_exclusivo_id: texto(form, `resp_${o}`),
        observacao: texto(form, `obs_${o}`),
      })),
      { onConflict: "cliente_id,obrigacao_id" },
    );
    if (error) falha(caminho, mensagemErro(error));
  }
  if (desmarcadas.length) {
    const { error } = await supabase
      .from("cliente_obrigacoes")
      .delete()
      .eq("cliente_id", clienteId)
      .in("obrigacao_id", desmarcadas);
    if (error) falha(caminho, mensagemErro(error));
  }
  revalidatePath(caminho);
  sucesso(caminho, `Obrigações salvas: ${marcadas.length} ativa(s) neste filtro.`);
}

/** Vincula todas as obrigações sugeridas pelo perfil (regime + particularidades). */
export async function vincularSugeridas(clienteId: string, ids: string[]) {
  await exigirAdmin();
  const caminho = `/clientes/${clienteId}`;
  if (!ids.length) sucesso(caminho, "Nenhuma obrigação sugerida para este perfil.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("cliente_obrigacoes")
    .upsert(ids.map((o) => ({ cliente_id: clienteId, obrigacao_id: o, ativa: true })), {
      onConflict: "cliente_id,obrigacao_id",
      ignoreDuplicates: true,
    });
  if (error) falha(caminho, mensagemErro(error));
  revalidatePath(caminho);
  sucesso(caminho, `${ids.length} obrigação(ões) sugerida(s) vinculada(s).`);
}

/** Edição em lote a partir da lista de clientes. Aplica só os campos preenchidos. */
export async function editarEmLote(voltar: string, form: FormData) {
  await exigirAdmin();
  const ids = form.getAll("ids").filter((v): v is string => typeof v === "string" && v !== "");
  if (!ids.length) falha(voltar, "Marque pelo menos um cliente.");
  const supabase = await createClient();
  const feitos: string[] = [];

  const regime = texto(form, "lote_regime");
  if (regime) {
    const { error } = await supabase.from("clientes").update({ regime_tributario: regime === "_limpar" ? null : regime }).in("id", ids);
    if (error) falha(voltar, mensagemErro(error));
    feitos.push("regime");
  }
  const status = texto(form, "lote_status");
  if (status) {
    const { error } = await supabase.from("clientes").update({ status }).in("id", ids);
    if (error) falha(voltar, mensagemErro(error));
    feitos.push("status");
  }
  const tipo = texto(form, "lote_tipo");
  if (tipo) {
    const { error } = await supabase.from("clientes").update({ tipo_cliente: tipo === "_limpar" ? null : tipo }).in("id", ids);
    if (error) falha(voltar, mensagemErro(error));
    feitos.push("tipo");
  }
  const tirar = texto(form, "lote_remover_particularidade");
  if (tirar) {
    const { error } = await supabase.from("cliente_particularidades").delete().in("cliente_id", ids).eq("particularidade_id", tirar);
    if (error) falha(voltar, mensagemErro(error));
    feitos.push("particularidade removida");
  }
  const part = texto(form, "lote_particularidade");
  if (part) {
    const { error } = await supabase
      .from("cliente_particularidades")
      .upsert(ids.map((cliente_id) => ({ cliente_id, particularidade_id: part })), { ignoreDuplicates: true });
    if (error) falha(voltar, mensagemErro(error));
    feitos.push("particularidade");
  }
  const deptoResp = texto(form, "lote_resp_depto");
  const usuarioResp = texto(form, "lote_resp_usuario");
  if (deptoResp && usuarioResp) {
    // mesma regra da tela Carteiras: o responsável também assume as tarefas em aberto
    const { data, error } = await supabase.rpc("atribuir_carteira", {
      p_clientes: ids,
      p_departamento: deptoResp,
      p_usuario: usuarioResp === "_sem" ? null : usuarioResp,
    });
    if (error) falha(voltar, mensagemErro(error));
    const r = (Array.isArray(data) ? data[0] : data) as { tarefas: number } | null;
    feitos.push(`responsável (${r?.tarefas ?? 0} tarefa(s) repassadas)`);
  }
  const obrigacao = texto(form, "lote_obrigacao");
  if (obrigacao) {
    const { error } = await supabase
      .from("cliente_obrigacoes")
      .upsert(ids.map((cliente_id) => ({ cliente_id, obrigacao_id: obrigacao, ativa: true })), {
        onConflict: "cliente_id,obrigacao_id",
      });
    if (error) falha(voltar, mensagemErro(error));
    feitos.push("obrigação");
  }
  if (form.get("lote_regras") === "on") {
    const { data, error } = await supabase.rpc("sincronizar_obrigacoes_clientes", { p_clientes: ids });
    if (error) falha(voltar, mensagemErro(error));
    const r = (Array.isArray(data) ? data[0] : data) as { vinculados: number; pausados: number } | null;
    feitos.push(`regras aplicadas (${r?.vinculados ?? 0} obrigação(ões) vinculadas, ${r?.pausados ?? 0} pausadas)`);
  }
  if (!feitos.length) falha(voltar, "Escolha o que aplicar aos clientes marcados.");
  revalidatePath("/clientes");
  sucesso(voltar, `${ids.length} cliente(s) atualizados: ${feitos.join(", ")}.`);
}

/** Particularidades que a tela "Configurar empresa" controla (as demais ficam como estão). */
const PARTICULARIDADES_CONFIG = [
  "Prestador de serviço",
  "Comércio",
  "Indústria",
  "Tem funcionários",
  "Só pró-labore",
  "Retenções na fonte",
  "Empregador doméstico",
  "Profissional liberal (PF)",
];

/** Salva as respostas da tela "Configurar empresa": regime, perfil e obrigações sem regra. */
export async function configurarCliente(clienteId: string, form: FormData) {
  await exigirAdmin();
  const caminho = `/clientes/${clienteId}/configurar`;
  const regime = texto(form, "regime");
  if (!regime) falha(caminho, "Responda a pergunta 1: qual é o regime tributário.");
  const supabase = await createClient();

  const { error: e1 } = await supabase.from("clientes").update({ regime_tributario: regime }).eq("id", clienteId);
  if (e1) falha(caminho, mensagemErro(e1));

  // perfil: respostas 2, 3 e 4 viram particularidades
  const pessoal = texto(form, "pessoal");
  const escolhidas = new Set([
    ...form.getAll("atividade").map(String),
    ...form.getAll("extra").map(String),
    ...(pessoal === "funcionarios" ? ["Tem funcionários"] : pessoal === "prolabore" ? ["Só pró-labore"] : []),
  ]);
  const { data: parts } = await supabase.from("particularidades").select("id, nome").in("nome", PARTICULARIDADES_CONFIG);
  const controladas = (parts ?? []).map((p) => p.id);
  if (controladas.length) {
    const { error } = await supabase
      .from("cliente_particularidades")
      .delete()
      .eq("cliente_id", clienteId)
      .in("particularidade_id", controladas);
    if (error) falha(caminho, mensagemErro(error));
  }
  const novas = (parts ?? []).filter((p) => escolhidas.has(p.nome)).map((p) => ({ cliente_id: clienteId, particularidade_id: p.id }));
  if (novas.length) {
    const { error } = await supabase.from("cliente_particularidades").insert(novas);
    if (error) falha(caminho, mensagemErro(error));
  }

  // obrigações com regra: o banco liga e pausa conforme o perfil
  const regras = await aplicarRegras(clienteId);

  // obrigações sem regra: as perguntadas na resposta 5
  const perguntadas = form.getAll("perguntada").map(String);
  const sim = new Set(form.getAll("obrigacao").map(String));
  const ligar = perguntadas.filter((o) => sim.has(o));
  const desligar = perguntadas.filter((o) => !sim.has(o));
  if (ligar.length) {
    const { error } = await supabase
      .from("cliente_obrigacoes")
      .upsert(ligar.map((o) => ({ cliente_id: clienteId, obrigacao_id: o, ativa: true })), { onConflict: "cliente_id,obrigacao_id" });
    if (error) falha(caminho, mensagemErro(error));
  }
  if (desligar.length) {
    const { error } = await supabase
      .from("cliente_obrigacoes")
      .update({ ativa: false })
      .eq("cliente_id", clienteId)
      .in("obrigacao_id", desligar);
    if (error) falha(caminho, mensagemErro(error));
  }

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${clienteId}`);
  sucesso(`/clientes/${clienteId}`, `Configuração concluída.${regras} ${ligar.length} obrigação(ões) marcada(s) nas perguntas.`);
}
