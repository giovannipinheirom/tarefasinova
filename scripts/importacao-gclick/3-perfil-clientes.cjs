const fs = require("fs");
const ExcelJS = require(process.argv[5]);
(async () => {
  const rows = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const cat = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  const freqDe = new Map(cat.map((o) => [`${o.nome}|${o.deptoG}`, o.freq]));
  // clientes da planilha anterior
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(process.argv[4]);
  const cli = [];
  wb.worksheets[0].eachRow((r, i) => { if (i > 1) { const v = r.values.slice(1).map((x) => (x && typeof x === "object" ? x.text ?? x.result : x)); cli.push({ tipo: v[0], insc: v[1] ? String(v[1]).replace(/\D/g, "") : "", apelido: String(v[2]).trim(), sistema: v[3] ? String(v[3]) : "" }); } });
  const porDoc = new Map(cli.filter((c) => c.insc).map((c) => [c.insc, c]));
  const porNome = new Map(cli.map((c) => [c.apelido.toUpperCase(), c]));
  const limpa = (s) => String(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const chaveCli = new Map(); const semMatch = new Map();
  for (const nome of new Set(rows.map((r) => r.cliente))) {
    const m = String(nome).match(/ - (\d{11,14})$/);
    let c = m ? porDoc.get(m[1]) : null;
    if (!c) { // tenta pelo nome (tira " - doc" e código do sistema)
      const base = String(nome).replace(/ - \d+$/, "").trim().toUpperCase();
      c = porNome.get(base) ?? cli.find((x) => base === `${x.apelido} ${x.sistema}`.toUpperCase().trim() || base.startsWith(x.apelido.toUpperCase() + " "));
    }
    if (c) chaveCli.set(nome, c.insc ? { insc: c.insc } : { sreg: c.apelido });
    else semMatch.set(nome, rows.filter((r) => r.cliente === nome).length);
  }
  console.log("clientes nas tarefas:", chaveCli.size + semMatch.size, "| casados:", chaveCli.size, "| sem correspondência:", semMatch.size);
  [...semMatch].slice(0, 15).forEach(([n, q]) => console.log("   ?", n, `(${q} tarefas)`));

  // obrigações ativas por cliente: mensais/diárias/semanais com vencimento >= 2026-08-01; anuais/sem/trim com vencimento >= 2025-11-01
  const ativo = new Map(); const ultimoVenc = new Map();
  for (const r of rows) {
    const k = chaveCli.get(r.cliente); if (!k) continue;
    const ob = `${limpa(r.assunto)}|${r.depto}`; const f = freqDe.get(ob);
    const corte = ["A", "S", "T"].includes(f) ? "2025-11-01" : "2026-08-01";
    if (r.venc < corte || r.status === "Dispensada") continue;
    const id = JSON.stringify(k);
    (ativo.get(id) ?? ativo.set(id, new Set()).get(id)).add(ob);
    const uk = id + "#" + ob; if (!ultimoVenc.has(uk) || ultimoVenc.get(uk) < r.venc) ultimoVenc.set(uk, r.venc);
  }
  const regras = [
    ["MEI", /^(DAS MEI|DASN-SIMEI)\|/],
    ["SIMPLES", /^(DAS SIMPLES|DEFIS|Parcelamento do Simples|Parcelamento Simples|DeSTDA|Importar NF .*\(Simples\))/],
    ["REAL", /LR \(|Lucro Real/],
    ["PRESUMIDO", /- LP \(|^COFINS \/ PIS\|/],
  ];
  const parts = [
    ["Prestador de serviço", /^(ISS|Giss Online|Importar NF Serviço)/],
    ["Comércio", /^(ICMS\||EFD ICMS\/IPI|Importar NF Comércio|DeSTDA)/],
    ["Indústria", /^IPI\|/],
    ["Tem funcionários", /^(Folha de pagamento|Adiantamento Salarial|Benefício|13º)/],
    ["Só pró-labore", /^Folha Só Pró Labore/],
    ["Empregador doméstico", /^Folha Doméstica/],
    ["Retenções na fonte", /^EFD Reinf - \(Ativo\)/],
  ];
  const perfis = []; const cont = {}; let conflitos = 0;
  for (const [id, obs] of ativo) {
    const lista = [...obs];
    const regs = regras.filter(([, re]) => lista.some((o) => re.test(o))).map(([r]) => r);
    if (regs.length > 1) conflitos++;
    let regime = regs[0] ?? null;
    if (regs.length > 1) {
      const recente = (rg) => lista.filter((o) => regras.find(([r]) => r === rg)[1].test(o)).map((o) => ultimoVenc.get(id + "#" + o)).sort().pop();
      regime = regs.sort((a, b) => (recente(b) > recente(a) ? 1 : -1))[0];
    }
    let ps = parts.filter(([, re]) => lista.some((o) => re.test(o))).map(([p]) => p);
    if (ps.includes("Tem funcionários")) ps = ps.filter((p) => p !== "Só pró-labore");
    perfis.push({ cli: JSON.parse(id), regime, parts: ps, obrigacoes: lista });
    cont[regime ?? "—"] = (cont[regime ?? "—"] || 0) + 1;
    ps.forEach((p) => (cont[p] = (cont[p] || 0) + 1));
  }
  fs.writeFileSync(process.argv[6], JSON.stringify({ chaveCli: [...chaveCli], perfis }, null, 0));
  console.log("clientes com obrigações ativas:", perfis.length, "| com mais de um regime nas tarefas:", conflitos);
  console.log(cont);
  console.log("vínculos cliente×obrigação:", perfis.reduce((s, p) => s + p.obrigacoes.length, 0));
})();
