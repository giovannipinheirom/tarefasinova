const fs = require("fs");
const rows = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const FERIADOS = new Set(["2025-01-01","2025-03-03","2025-03-04","2025-04-18","2025-04-21","2025-05-01","2025-06-19","2025-09-07","2025-10-12","2025-11-02","2025-11-15","2025-11-20","2025-12-25",
 "2026-01-01","2026-02-16","2026-02-17","2026-04-03","2026-04-21","2026-05-01","2026-06-04","2026-09-07","2026-10-12","2026-11-02","2026-11-15","2026-11-20","2026-12-25",
 "2027-01-01","2027-02-08","2027-02-09","2027-03-26","2027-04-21","2027-05-01","2027-05-27","2027-09-07","2027-10-12","2027-11-02","2027-11-15","2027-11-20","2027-12-25"]);
const iso = (d) => d.toISOString().slice(0, 10);
const util = (s) => { const d = new Date(s + "T12:00:00Z"); const w = d.getUTCDay(); return w !== 0 && w !== 6 && !FERIADOS.has(s); };
const nUtil = (s) => { let n = 0; const d = new Date(s.slice(0, 8) + "01T12:00:00Z"); while (iso(d) <= s) { if (util(iso(d))) n++; d.setUTCDate(d.getUTCDate() + 1); } return util(s) ? n : null; };
const MES = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
const DEP = { "Contabilidade": "Contábil", "Departamento Pessoal": "Pessoal (Folha)" };
const limpa = (s) => String(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

// competência → { freq, mesComp (1-12), ano, data ISO, cota }
function comp(c, venc) {
  let m;
  if ((m = c.match(/^([A-Z]{3})\/(\d{4})$/))) return { freq: "M", ano: +m[2], mes: MES.indexOf(m[1]) + 1 };
  if ((m = c.match(/^Trimestre (\d)\.0\/(\d{4})(?: \(Cota (\d)\))?$/))) return { freq: "T", ano: +m[2], mes: +m[1] * 3, cota: m[3] ? +m[3] : null };
  if ((m = c.match(/^Semestre (\d)\.0\/(\d{4})$/))) return { freq: "S", ano: +m[2], mes: +m[1] * 6 };
  if ((m = c.match(/^(\d{4})$/))) return { freq: "A", ano: +m[1], mes: 12 };
  if ((m = c.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) return { freq: "D", ano: +m[3], mes: +m[2], dia: `${m[3]}-${m[2]}-${m[1]}` };
  if ((m = c.match(/^Semana (\d) (\d{1,2})\/(\d{4})$/))) return { freq: "L", ano: +m[3], mes: +m[2], dia: venc };
  return null;
}
const moda = (arr) => { const c = {}; arr.forEach((x) => (c[x] = (c[x] || 0) + 1)); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0]; };
const mediana = (a) => { const s = [...a].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const dd = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

const grupos = {};
const naoReconhecidas = new Set();
for (const r of rows) {
  const assunto = limpa(r.assunto);
  const c = comp(r.comp, r.venc);
  if (!c) { naoReconhecidas.add(r.comp); continue; }
  r._c = c; r._assunto = assunto;
  const k = `${assunto}|${r.depto}`;
  (grupos[k] ??= []).push(r);
}
const catalogo = [];
for (const [k, lista] of Object.entries(grupos)) {
  const [nome, deptoG] = k.split("|");
  const freq = moda(lista.map((r) => r._c.freq));
  // meses entre competência e vencimento
  const rel = lista.map((r) => (Number(r.venc.slice(0, 4)) * 12 + Number(r.venc.slice(5, 7)) - 1) - (r._c.ano * 12 + r._c.mes - 1));
  let mesesApos = Number(moda(rel));
  let mesesComp = [];
  if (freq === "A") {
    // anual: se vence antes de dezembro do ano da competência, a competência passa a ser o próprio mês do vencimento
    if (mesesApos < 0) { const mv = Number(moda(lista.map((r) => r.venc.slice(5, 7)))); mesesComp = [mv]; mesesApos = 0; }
    else mesesComp = [12];
  } else if (freq === "S") mesesComp = [6, 12];
  else if (freq === "T") mesesComp = [3, 6, 9, 12];
  // dia útil?
  const ns = lista.map((r) => nUtil(r.venc)).filter((x) => x != null);
  const nModa = Number(moda(ns));
  const fracUtil = ns.filter((x) => x === nModa).length / lista.length;
  const dias = lista.map((r) => Number(r.venc.slice(8, 10)));
  const ultimoDia = lista.filter((r) => { const d = new Date(r.venc + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.getUTCDate() === 1 || !util(iso(d)); }).length / lista.length;
  let tipo = "corrido", dia;
  // dia nominal = mais comum entre os vencimentos que caíram em dia útil e não foram ajustados
  const diasUteis = lista.filter((r) => util(r.venc)).map((r) => Number(r.venc.slice(8, 10)));
  const nominal = Number(moda(diasUteis.length ? diasUteis : dias));
  const fracNominal = dias.filter((d) => d === nominal).length / lista.length;
  if (fracUtil > fracNominal + 0.15 && nModa <= 10) { tipo = "util"; dia = nModa; }
  else if (/[ÚU]ltimo Dia/i.test(nome) || (nominal >= 28 && ultimoDia > 0.6)) { dia = 31; }
  else dia = nominal;
  const antes = lista.filter((r) => Number(r.venc.slice(8, 10)) < dia).length, depois = lista.filter((r) => Number(r.venc.slice(8, 10)) > dia).length;
  catalogo.push({
    nome, deptoG, depto: DEP[deptoG] ?? deptoG, freq, dia, tipo, mesesApos, mesesComp,
    ajuste: depois > antes ? "postergar" : "antecipar",
    meta: Math.max(0, mediana(lista.map((r) => dd(r.meta, r.venc)))),
    acao: Math.max(0, mediana(lista.map((r) => dd(r.acao, r.venc)))),
    tarefas: lista.length, clientes: new Set(lista.map((r) => r.cliente)).size,
  });
}
catalogo.sort((a, b) => b.tarefas - a.tarefas);
fs.writeFileSync(process.argv[3], JSON.stringify(catalogo, null, 1));
console.log("competências não reconhecidas:", [...naoReconhecidas].slice(0, 10));
for (const o of catalogo) console.log(`${o.freq} | ${o.depto.padEnd(16)} | ${o.nome.slice(0, 55).padEnd(55)} | ${o.tipo === "util" ? `${o.dia}º útil` : `dia ${o.dia}`} +${o.mesesApos}m ${o.mesesComp.length ? "meses " + o.mesesComp.join(",") : ""} ${o.ajuste} | meta ${o.meta}d ação ${o.acao}d | ${o.tarefas}t/${o.clientes}c`);
