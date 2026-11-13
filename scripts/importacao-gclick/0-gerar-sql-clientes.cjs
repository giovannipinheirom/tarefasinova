const ExcelJS = require(process.argv[3]);
const fs = require("fs");
const q = (v) => (v === null || v === undefined || v === "" ? "null" : "'" + String(v).replace(/'/g, "''").trim() + "'");
(async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(process.argv[2]);
  const ws = wb.worksheets[0]; const rows = [];
  ws.eachRow((r, i) => { if (i > 1) rows.push(r.values.slice(1).map(v => v && typeof v === "object" ? (v instanceof Date ? v.toISOString().slice(0,10) : v.text ?? v.result) : v)); });
  const stat = { Ativo: "ativo", Suspenso: "suspenso", Desativado: "inativo" };
  const comDoc = [], semDoc = [], pulados = []; let mei = 0, pf = 0;
  for (const r of rows) {
    const [tipo, insc, apelido, sistema, tipoCli, status, compl, respLegal, inicio] = r;
    if ((compl ?? "") === "Exemplo" || /^Exemplo -/.test(apelido ?? "")) { pulados.push(apelido); continue; }
    const dig = insc ? String(insc).replace(/\D/g, "") : "";
    let regime = null;
    if (tipo === "CPF") { regime = "PF"; pf++; }
    else if (tipo === "CNPJ" && /^\d{2}\.\d{3}\.\d{3}\s+\S/.test(apelido ?? "")) { regime = "MEI"; mei++; }
    const nome = String(apelido).trim();
    const vals = [q(tipo), q(dig || null), q(nome), q(nome), q(sistema), q(tipoCli), q(stat[status] ?? "ativo"),
      compl ? `(select id from public.status_complementares where nome = ${q(compl)})` : "null",
      q(respLegal), q(inicio), regime ? q(regime) : "null", "'gclick'"].join(", ");
    (dig ? comDoc : semDoc).push({ vals, nome });
  }
  const cols = "tipo_inscricao, inscricao, razao_social, apelido, codigo_sistema, tipo_cliente, status, status_complementar_id, responsavel_legal_nome, data_inicio, regime_tributario, origem";
  let sql = "-- Importação de clientes do G-Click (" + (comDoc.length + semDoc.length) + " clientes)\n";
  sql += "insert into public.status_complementares (nome) values ('Em Abertura'),('Em Carteira'),('Inativo'),('Baixado') on conflict (nome) do nothing;\n\n";
  sql += `insert into public.clientes (${cols}) values\n` + comDoc.map(c => `  (${c.vals})`).join(",\n") +
    "\non conflict (tipo_inscricao, inscricao) do update set\n  apelido = excluded.apelido, codigo_sistema = excluded.codigo_sistema, tipo_cliente = excluded.tipo_cliente,\n  status = excluded.status, status_complementar_id = excluded.status_complementar_id,\n  responsavel_legal_nome = excluded.responsavel_legal_nome, data_inicio = excluded.data_inicio,\n  regime_tributario = coalesce(public.clientes.regime_tributario, excluded.regime_tributario), origem = excluded.origem;\n\n";
  for (const c of semDoc) {
    sql += `insert into public.clientes (${cols}) select ${c.vals}\n  where not exists (select 1 from public.clientes where tipo_inscricao = 'SREG' and apelido = ${q(c.nome)});\n`;
  }
  sql += "\nselect count(*) filter (where origem = 'gclick') as importados, count(*) filter (where regime_tributario = 'MEI') as mei,\n       count(*) filter (where regime_tributario = 'PF') as pf, count(*) filter (where status = 'ativo') as ativos from public.clientes;\n";
  fs.writeFileSync(process.argv[4], sql);
  console.log({ comDocumento: comDoc.length, semDocumento: semDoc.length, exemplosPulados: pulados.length, mei, pf, bytes: sql.length });
})();
