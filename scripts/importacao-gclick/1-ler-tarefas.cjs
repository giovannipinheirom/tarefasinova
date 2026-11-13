const ExcelJS = require(process.argv[3]);
const fs = require("fs");
(async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(process.argv[2]);
  const ws = wb.worksheets[0]; const rows = [];
  ws.eachRow((r, i) => { if (i > 1) { const v = r.values.slice(1).map(x => x && typeof x === "object" ? (x instanceof Date ? x.toISOString().slice(0,10) : x.text ?? x.result) : x); rows.push({ status: v[0], depto: v[1], assunto: v[2], comp: String(v[3]), cliente: v[4], stCli: v[5], acao: v[6], meta: v[7], venc: v[8], conc: v[9] }); } });
  fs.writeFileSync(process.argv[4], JSON.stringify(rows));
  const g = {};
  for (const r of rows) {
    const k = r.assunto; const x = (g[k] ??= { depto: new Set(), n: 0, comps: new Set(), clientes: new Set(), dias: {}, relMes: {}, acaoAntes: [], metaAntes: [] });
    x.depto.add(r.depto); x.n++; x.comps.add(r.comp); x.clientes.add(r.cliente);
    const dv = Number(String(r.venc).slice(8, 10)); x.dias[dv] = (x.dias[dv] || 0) + 1;
    const m = String(r.comp).match(/^([A-Z]{3})\/(\d{4})$/);
    if (m) { const meses = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"]; const cm = Number(m[2]) * 12 + meses.indexOf(m[1]); const vm = Number(String(r.venc).slice(0,4)) * 12 + Number(String(r.venc).slice(5,7)) - 1; const d = vm - cm; x.relMes[d] = (x.relMes[d] || 0) + 1; }
    const dd = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
    x.acaoAntes.push(dd(r.acao, r.venc)); x.metaAntes.push(dd(r.meta, r.venc));
  }
  const med = (a) => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
  const out = Object.entries(g).sort((a, b) => b[1].n - a[1].n).map(([k, x]) => {
    const topDias = Object.entries(x.dias).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([d, n]) => `${d}(${n})`).join(" ");
    const rel = Object.entries(x.relMes).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([d, n]) => `+${d}(${n})`).join(" ");
    const comps = [...x.comps].slice(0, 3).join(", ");
    return `${String(x.n).padStart(5)} | ${[...x.depto].join("/")} | ${k} | cli=${x.clientes.size} | comp ex: ${comps} | venc dia: ${topDias} | mês: ${rel} | ação-${med(x.acaoAntes)}d meta-${med(x.metaAntes)}d`;
  });
  console.log(out.join("\n"));
})();
