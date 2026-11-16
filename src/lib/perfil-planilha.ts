import "server-only";
import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REGIMES, STATUS_CLIENTE } from "@/lib/dominio";

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9@._-]+/g, " ")
    .trim();
const digitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const marcado = (v: unknown) => ["x", "sim", "s", "1", "ok", "true", "v"].includes(norm(v).replace(/\s/g, "")) || String(v ?? "").includes("✓");

type Base = {
  clientes: {
    id: string;
    codigo_sistema: string | null;
    inscricao: string | null;
    razao_social: string;
    apelido: string | null;
    regime_tributario: string | null;
    tipo_cliente: string | null;
    status: string;
    cliente_particularidades: { particularidade_id: string }[];
    cliente_responsaveis: { departamento_id: string; usuario_id: string }[];
  }[];
  particularidades: { id: string; nome: string }[];
  departamentos: { id: string; nome: string }[];
  usuarios: { id: string; nome: string; email: string }[];
};

async function carregarBase(supabase: SupabaseClient): Promise<Base> {
  const clientes: Base["clientes"] = [];
  for (let de = 0; de < 10000; de += 1000) {
    const { data, error } = await supabase
      .from("clientes")
      .select(
        "id, codigo_sistema, inscricao, razao_social, apelido, regime_tributario, tipo_cliente, status, cliente_particularidades(particularidade_id), cliente_responsaveis(departamento_id, usuario_id)",
      )
      .order("razao_social")
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    clientes.push(...((data ?? []) as Base["clientes"]));
    if (!data || data.length < 1000) break;
  }
  const [{ data: particularidades }, { data: departamentos }, { data: usuarios }] = await Promise.all([
    supabase.from("particularidades").select("id, nome").order("nome"),
    supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("usuarios").select("id, nome, email").eq("ativo", true).order("nome"),
  ]);
  return { clientes, particularidades: particularidades ?? [], departamentos: departamentos ?? [], usuarios: usuarios ?? [] };
}

const COR = "FF8E2381";

/** Planilha com todas as empresas e o perfil atual, pronta para editar e importar de volta. */
export async function gerarPlanilhaPerfil(supabase: SupabaseClient, soAtivos: boolean) {
  const b = await carregarBase(supabase);
  const lista = soAtivos ? b.clientes.filter((c) => c.status === "ativo") : b.clientes;
  const emailDe = new Map(b.usuarios.map((u) => [u.id, u.email]));

  const wb = new ExcelJS.Workbook();
  wb.creator = "Tarefas Inova";
  const ws = wb.addWorksheet("Empresas", { views: [{ state: "frozen", xSplit: 4, ySplit: 1 }] });
  const cab = [
    "ID (não alterar)",
    "Código",
    "CNPJ/CPF",
    "Empresa",
    "Regime",
    "Tipo de cliente",
    "Status",
    ...b.particularidades.map((p) => p.nome),
    ...b.departamentos.map((d) => `Responsável ${d.nome} (e-mail)`),
  ];
  ws.addRow(cab);
  for (const c of lista) {
    const parts = new Set(c.cliente_particularidades.map((x) => x.particularidade_id));
    const resp = new Map(c.cliente_responsaveis.map((r) => [r.departamento_id, r.usuario_id]));
    ws.addRow([
      c.id,
      c.codigo_sistema ?? "",
      c.inscricao ?? "",
      c.apelido || c.razao_social,
      c.regime_tributario ? REGIMES[c.regime_tributario] ?? c.regime_tributario : "",
      c.tipo_cliente ?? "",
      STATUS_CLIENTE[c.status] ?? c.status,
      ...b.particularidades.map((p) => (parts.has(p.id) ? "X" : "")),
      ...b.departamentos.map((d) => emailDe.get(resp.get(d.id) ?? "") ?? ""),
    ]);
  }

  // aparência
  const h = ws.getRow(1);
  h.height = 48;
  h.eachCell((cell, i) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { wrapText: true, vertical: "middle", horizontal: i > 7 ? "center" : "left" };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: i <= 4 ? "FF64748B" : i <= 7 ? COR : i <= 7 + b.particularidades.length ? "FF5A6BB2" : "FF0F766E" } };
  });
  ws.getColumn(1).width = 12;
  ws.getColumn(1).font = { color: { argb: "FF94A3B8" }, size: 8 };
  ws.getColumn(2).width = 10;
  ws.getColumn(3).width = 18;
  ws.getColumn(4).width = 40;
  ws.getColumn(5).width = 18;
  ws.getColumn(6).width = 14;
  ws.getColumn(7).width = 12;
  b.particularidades.forEach((_, i) => {
    const col = ws.getColumn(8 + i);
    col.width = 13;
    col.alignment = { horizontal: "center" };
  });
  b.departamentos.forEach((_, i) => (ws.getColumn(8 + b.particularidades.length + i).width = 28));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };

  // listas de opções (aba Listas) + validação
  const li = wb.addWorksheet("Listas");
  li.addRow(["Regimes", "Status", "Tipo de cliente", "E-mails da equipe", "Nome"]);
  const regimes = Object.values(REGIMES);
  const status = Object.values(STATUS_CLIENTE);
  const max = Math.max(regimes.length, status.length, b.usuarios.length, 2);
  for (let i = 0; i < max; i++)
    li.addRow([regimes[i] ?? "", status[i] ?? "", ["Fixo", "Eventual"][i] ?? "", b.usuarios[i]?.email ?? "", b.usuarios[i]?.nome ?? ""]);
  li.getRow(1).font = { bold: true };
  li.columns.forEach((c) => (c.width = 30));
  const fim = lista.length + 1;
  const valida = (col: number, ref: string) => {
    for (let r = 2; r <= Math.max(fim, 2); r++)
      ws.getCell(r, col).dataValidation = { type: "list", allowBlank: true, formulae: [ref], showErrorMessage: false };
  };
  valida(5, `Listas!$A$2:$A$${regimes.length + 1}`);
  valida(6, `Listas!$C$2:$C$3`);
  valida(7, `Listas!$B$2:$B$${status.length + 1}`);
  b.particularidades.forEach((_, i) => valida(8 + i, '"X"'));
  if (b.usuarios.length) b.departamentos.forEach((_, i) => valida(8 + b.particularidades.length + i, `Listas!$D$2:$D$${b.usuarios.length + 1}`));

  const como = wb.addWorksheet("Como preencher");
  [
    "PERFIL DAS EMPRESAS EM LOTE — Tarefas Inova",
    "",
    "1. Edite a aba Empresas. Não altere a coluna ID (é como o sistema reconhece a empresa).",
    "   Para incluir uma empresa que já existe no sistema mas não está na planilha, deixe o ID vazio e preencha o CNPJ/CPF ou o Código.",
    "2. Regime, Tipo de cliente e Status: escolha na lista. Célula vazia = não muda.",
    "3. Particularidades: marque X nas que a empresa tem. Sem X = a empresa NÃO tem aquela particularidade.",
    "4. Responsável de cada departamento: e-mail de alguém da equipe (veja a aba Listas). Vazio = não muda; escreva - para tirar o responsável.",
    "   Ao trocar o responsável, as tarefas em aberto da empresa naquele departamento passam para a nova pessoa.",
    "5. Salve e envie em Clientes → Perfil em lote. As regras das obrigações são reaplicadas às empresas alteradas",
    "   (vincula as obrigações que passam a valer e pausa as que deixam de valer).",
    "",
    "Novas empresas devem ser cadastradas em Clientes → Importar clientes.",
  ].forEach((t, i) => {
    const r = como.addRow([t]);
    if (i === 0) r.font = { bold: true, size: 14, color: { argb: COR } };
  });
  como.getColumn(1).width = 130;
  wb.views = [{ activeTab: 0, x: 0, y: 0, width: 10000, height: 20000, firstSheet: 0, visibility: "visible" }];

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export type ResultadoPerfil = { linhas: number; alteradas: number; parts: number; responsaveis: number; tarefas: number; vinculados: number; pausados: number; avisos: string[] };

/** Lê a planilha de perfil e aplica as mudanças (só o que mudou). */
export async function aplicarPlanilhaPerfil(supabase: SupabaseClient, arquivo: File, aplicarRegras: boolean): Promise<ResultadoPerfil> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await arquivo.arrayBuffer()) as unknown as ArrayBuffer);
  const ws = wb.getWorksheet("Empresas") ?? wb.worksheets[0];
  if (!ws) throw new Error("A planilha está vazia.");

  const b = await carregarBase(supabase);
  const avisos: string[] = [];

  // cabeçalhos
  const cab = new Map<number, string>();
  ws.getRow(1).eachCell((cell, col) => cab.set(col, norm(cell.text)));
  const achar = (...nomes: string[]) => [...cab.entries()].find(([, v]) => nomes.some((n) => v === n || v.startsWith(n)))?.[0];
  const cId = achar("id");
  const cCod = achar("codigo");
  const cDoc = achar("cnpj cpf", "cnpj", "cpf", "documento");
  const cReg = achar("regime");
  const cTipo = achar("tipo de cliente", "tipo");
  const cSt = achar("status");
  const colPart = new Map<number, string>();
  for (const p of b.particularidades) {
    const col = [...cab.entries()].find(([, v]) => v === norm(p.nome))?.[0];
    if (col) colPart.set(col, p.id);
  }
  const colResp = new Map<number, string>();
  for (const d of b.departamentos) {
    const col = [...cab.entries()].find(([, v]) => v.startsWith(`responsavel ${norm(d.nome)}`))?.[0];
    if (col) colResp.set(col, d.id);
  }
  if (!cId && !cDoc && !cCod) throw new Error("Não encontrei as colunas ID, CNPJ/CPF ou Código. Use a planilha modelo.");

  const porId = new Map(b.clientes.map((c) => [c.id, c]));
  const porDoc = new Map(b.clientes.filter((c) => c.inscricao).map((c) => [digitos(c.inscricao), c]));
  const porCod = new Map(b.clientes.filter((c) => c.codigo_sistema).map((c) => [norm(c.codigo_sistema), c]));
  const regimePorTexto = new Map<string, string>();
  Object.entries(REGIMES).forEach(([k, v]) => {
    regimePorTexto.set(norm(k), k);
    regimePorTexto.set(norm(v), k);
  });
  regimePorTexto.set("simples", "SIMPLES");
  regimePorTexto.set("presumido", "PRESUMIDO");
  regimePorTexto.set("real", "REAL");
  const statusPorTexto = new Map<string, string>();
  Object.entries(STATUS_CLIENTE).forEach(([k, v]) => {
    statusPorTexto.set(norm(k), k);
    statusPorTexto.set(norm(v), k);
  });
  const usuarioPorEmail = new Map(b.usuarios.map((u) => [u.email.toLowerCase(), u.id]));

  let linhas = 0;
  const alteradas = new Set<string>();
  const adicionar = new Map<string, string[]>(); // particularidade -> clientes
  const remover = new Map<string, string[]>();
  const atribuir = new Map<string, string[]>(); // "depto|usuario" -> clientes
  const updates: { id: string; dados: Record<string, string | null> }[] = [];

  ws.eachRow((row, n) => {
    if (n === 1) return;
    const v = (col?: number) => (col ? row.getCell(col).text.trim() : "");
    const c = porId.get(v(cId)) ?? (digitos(v(cDoc)).length >= 5 ? porDoc.get(digitos(v(cDoc))) : undefined) ?? (v(cCod) ? porCod.get(norm(v(cCod))) : undefined);
    if (!c) {
      if (v(cId) || v(cDoc) || v(cCod)) avisos.push(`Linha ${n}: empresa não encontrada (${v(cDoc) || v(cCod) || v(cId)}).`);
      return;
    }
    linhas++;
    const dados: Record<string, string | null> = {};
    const reg = v(cReg);
    if (reg) {
      const k = regimePorTexto.get(norm(reg));
      if (!k) avisos.push(`Linha ${n}: regime "${reg}" não reconhecido.`);
      else if (k !== c.regime_tributario) dados.regime_tributario = k;
    }
    const tipo = v(cTipo);
    if (tipo && tipo !== (c.tipo_cliente ?? "")) dados.tipo_cliente = tipo === "-" ? null : tipo;
    const st = v(cSt);
    if (st) {
      const k = statusPorTexto.get(norm(st));
      if (!k) avisos.push(`Linha ${n}: status "${st}" não reconhecido.`);
      else if (k !== c.status) dados.status = k;
    }
    if (Object.keys(dados).length) {
      updates.push({ id: c.id, dados });
      alteradas.add(c.id);
    }

    if (colPart.size) {
      const tem = new Set(c.cliente_particularidades.map((x) => x.particularidade_id));
      for (const [col, pid] of colPart) {
        const quer = marcado(row.getCell(col).text);
        if (quer && !tem.has(pid)) adicionar.set(pid, [...(adicionar.get(pid) ?? []), c.id]);
        if (!quer && tem.has(pid)) remover.set(pid, [...(remover.get(pid) ?? []), c.id]);
        if (quer !== tem.has(pid)) alteradas.add(c.id);
      }
    }

    const atual = new Map(c.cliente_responsaveis.map((r) => [r.departamento_id, r.usuario_id]));
    for (const [col, did] of colResp) {
      const t = row.getCell(col).text.trim().toLowerCase();
      if (!t) continue;
      const uid = t === "-" ? "_sem" : usuarioPorEmail.get(t);
      if (!uid) {
        avisos.push(`Linha ${n}: e-mail "${t}" não é de ninguém ativo na equipe.`);
        continue;
      }
      if ((atual.get(did) ?? "_sem") === uid) continue;
      const k = `${did}|${uid}`;
      atribuir.set(k, [...(atribuir.get(k) ?? []), c.id]);
    }
  });

  for (const u of updates) {
    const { error } = await supabase.from("clientes").update(u.dados).eq("id", u.id);
    if (error) avisos.push(`Erro ao salvar empresa ${u.id}: ${error.message}`);
  }
  let parts = 0;
  for (const [pid, ids] of adicionar) {
    const { error } = await supabase.from("cliente_particularidades").upsert(
      ids.map((cliente_id) => ({ cliente_id, particularidade_id: pid })),
      { ignoreDuplicates: true },
    );
    if (error) avisos.push(error.message);
    else parts += ids.length;
  }
  for (const [pid, ids] of remover) {
    const { error } = await supabase.from("cliente_particularidades").delete().eq("particularidade_id", pid).in("cliente_id", ids);
    if (error) avisos.push(error.message);
    else parts += ids.length;
  }
  let responsaveis = 0;
  let tarefas = 0;
  for (const [k, ids] of atribuir) {
    const [did, uid] = k.split("|");
    const { data, error } = await supabase.rpc("atribuir_carteira", { p_clientes: ids, p_departamento: did, p_usuario: uid === "_sem" ? null : uid });
    if (error) avisos.push(error.message);
    else {
      responsaveis += ids.length;
      const r = (Array.isArray(data) ? data[0] : data) as { tarefas: number } | null;
      tarefas += r?.tarefas ?? 0;
    }
  }
  let vinculados = 0;
  let pausados = 0;
  if (aplicarRegras && alteradas.size) {
    const { data, error } = await supabase.rpc("sincronizar_obrigacoes_clientes", { p_clientes: [...alteradas] });
    if (error) avisos.push(error.message);
    const r = (Array.isArray(data) ? data[0] : data) as { vinculados: number; pausados: number } | null;
    vinculados = r?.vinculados ?? 0;
    pausados = r?.pausados ?? 0;
  }
  return { linhas, alteradas: alteradas.size, parts, responsaveis, tarefas, vinculados, pausados, avisos };
}
