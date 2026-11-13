import "server-only";
import ExcelJS from "exceljs";

export type ClienteImportado = Record<string, string | number | null>;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Cabeçalhos aceitos → coluna do banco (inclui os nomes do export do G-Click). */
const COLUNAS: Record<string, string> = {
  "tipo da inscricao": "tipo_inscricao",
  "tipo inscricao": "tipo_inscricao",
  inscricao: "inscricao",
  cnpj: "inscricao",
  cpf: "inscricao",
  "cnpj cpf": "inscricao",
  documento: "inscricao",
  "razao social": "razao_social",
  nome: "razao_social",
  cliente: "razao_social",
  apelido: "apelido",
  fantasia: "apelido",
  "nome fantasia": "apelido",
  sistema: "codigo_sistema",
  "id do cliente": "codigo_sistema",
  codigo: "codigo_sistema",
  "tipo do cliente": "tipo_cliente",
  "tipo cliente": "tipo_cliente",
  tipo: "tipo_cliente",
  "status complementar": "status_complementar",
  "responsavel legal nome": "responsavel_legal_nome",
  "status do cliente": "status",
  status: "status",
  regime: "regime_tributario",
  "regime tributario": "regime_tributario",
  "data de inicio": "data_inicio",
  "data inicio": "data_inicio",
  "data de fim": "data_fim",
  "data fim": "data_fim",
  "data de nascimento": "data_nascimento",
  nascimento: "data_nascimento",
  "data de abertura": "data_nascimento",
  honorario: "honorario",
  "responsavel legal": "responsavel_legal_nome",
  cep: "cep",
  rua: "rua",
  logradouro: "rua",
  endereco: "rua",
  numero: "numero",
  complemento: "complemento",
  bairro: "bairro",
  cidade: "cidade",
  municipio: "cidade",
  estado: "uf",
  uf: "uf",
  observacoes: "observacoes",
  observacao: "observacoes",
};

const REGIME: [RegExp, string][] = [
  [/mei|microempreendedor/, "MEI"],
  [/simples/, "SIMPLES"],
  [/presumido/, "PRESUMIDO"],
  [/real/, "REAL"],
  [/imune|isent/, "IMUNE_ISENTA"],
  [/fisica|^pf$/, "PF"],
];

function data(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}/.test(v.trim()) ? v.trim().slice(0, 10) : null;
}

function textoCelula(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === "object" && v !== null) {
    if ("text" in v) return String((v as { text: unknown }).text).trim() || null;
    if ("result" in v) return String((v as { result: unknown }).result).trim() || null;
    if ("richText" in v)
      return (v as { richText: { text: string }[] }).richText.map((r) => r.text).join("").trim() || null;
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  return s === "" ? null : s;
}

function parseCsv(texto: string): string[][] {
  const sep = (texto.split("\n")[0].match(/;/g)?.length ?? 0) >= (texto.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const linhas: string[][] = [];
  let campo = "";
  let linha: string[] = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else campo += c;
  }
  if (campo || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((x) => x.trim() !== ""));
}

/** Lê a planilha e devolve os clientes normalizados + avisos por linha. */
export async function lerPlanilha(arquivo: File): Promise<{ clientes: ClienteImportado[]; avisos: string[]; colunas: string[] }> {
  let grade: unknown[][];
  const nome = arquivo.name.toLowerCase();
  if (nome.endsWith(".csv") || nome.endsWith(".txt")) {
    const buf = Buffer.from(await arquivo.arrayBuffer());
    let txt = buf.toString("utf8");
    if (txt.includes("�")) txt = buf.toString("latin1");
    grade = parseCsv(txt.replace(/^﻿/, ""));
  } else if (nome.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await arquivo.arrayBuffer());
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("A planilha está vazia.");
    grade = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const valores = row.values as unknown[];
      grade.push(valores.slice(1));
    });
  } else {
    throw new Error("Envie um arquivo .xlsx ou .csv.");
  }

  // acha a linha de cabeçalho (primeira com 'nome'/'razao social')
  const idxCab = grade.findIndex((l) => l.some((c) => ["razao social", "nome", "cliente", "apelido"].includes(norm(textoCelula(c) ?? ""))));
  if (idxCab < 0) throw new Error('Não encontrei a coluna "Razão Social", "Nome" ou "Apelido" no cabeçalho.');
  const cab = grade[idxCab].map((c) => COLUNAS[norm(textoCelula(c) ?? "")] ?? null);
  const colunas = [...new Set(cab.filter((c): c is string => !!c))];

  const clientes: ClienteImportado[] = [];
  const avisos: string[] = [];
  grade.slice(idxCab + 1).forEach((linha, i) => {
    const n = idxCab + i + 2; // número da linha na planilha
    const c: ClienteImportado = {};
    cab.forEach((col, j) => {
      if (!col || c[col] != null) return;
      const v = linha[j];
      c[col] = col.startsWith("data_") ? data(v instanceof Date ? v : textoCelula(v)) : textoCelula(v);
    });
    // Export do G-Click traz só "Apelido": usa como razão social
    if (!c.razao_social && c.apelido) c.razao_social = c.apelido;
    // clientes-modelo do G-Click ("Exemplo - Simples Comércio" etc.) não são clientes reais
    if (String(c.status_complementar ?? "").toLowerCase() === "exemplo" || /^exemplos*-/i.test(String(c.razao_social ?? ""))) {
      avisos.push(`Linha ${n}: cliente-modelo do G-Click ignorado (${c.razao_social}).`);
      return;
    }
    if (!c.razao_social) {
      if (Object.values(c).some(Boolean)) avisos.push(`Linha ${n}: sem razão social — ignorada.`);
      return;
    }
    const dig = c.inscricao ? String(c.inscricao).replace(/\D/g, "") : "";
    const tipo = norm(String(c.tipo_inscricao ?? ""));
    c.tipo_inscricao = tipo.includes("cpf") ? "CPF" : tipo.includes("cei") ? "CEI" : tipo.includes("sem") ? "SREG" : tipo.includes("cnpj") ? "CNPJ" : dig.length === 11 ? "CPF" : dig.length === 14 ? "CNPJ" : dig ? "CNPJ" : "SREG";
    c.inscricao = dig || null;
    if (c.tipo_inscricao === "CNPJ" && dig && dig.length !== 14) avisos.push(`Linha ${n}: CNPJ com ${dig.length} dígitos.`);
    if (c.tipo_inscricao === "CPF" && dig && dig.length !== 11) avisos.push(`Linha ${n}: CPF com ${dig.length} dígitos.`);

    const st = norm(String(c.status ?? "ativo"));
    c.status = st.startsWith("inativ") || st.startsWith("desativ") ? "inativo" : st.startsWith("suspens") ? "suspenso" : st.startsWith("encerr") || st.startsWith("baix") ? "encerrado" : st.startsWith("prosp") ? "prospect" : "ativo";
    if (c.regime_tributario) {
      const r = norm(String(c.regime_tributario));
      c.regime_tributario = REGIME.find(([re]) => re.test(r))?.[1] ?? "OUTRO";
    }
    if (c.honorario != null) {
      const h = Number(String(c.honorario).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
      c.honorario = Number.isFinite(h) ? h : null;
    }
    if (c.uf) c.uf = String(c.uf).toUpperCase().slice(0, 2);
    if (c.cep) c.cep = String(c.cep).replace(/\D/g, "") || null;
    clientes.push(c);
  });
  return { clientes, avisos, colunas };
}
