const fs = require("fs");
const [rowsF, catF, perfF, outDir] = process.argv.slice(2);
const rows = JSON.parse(fs.readFileSync(rowsF, "utf8"));
const cat = JSON.parse(fs.readFileSync(catF, "utf8"));
const { chaveCli, perfis } = JSON.parse(fs.readFileSync(perfF, "utf8"));
const cli = new Map(chaveCli);
const q = (v) => (v === null || v === undefined || v === "" ? "null" : "'" + String(v).replace(/'/g, "''") + "'");
const limpa = (s) => String(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const SEM_MULTA = /^(Solicitação|Revisão|Conciliação|Controle|Fechamento|Importar NF|Programação|Verificar|Lançamentos|Cobrança|Folha de Ponto|Férias|E-Social - Sem)/;
const catPorChave = new Map(cat.map((o) => [`${o.nome}|${o.deptoG}`, o]));

// 1) catálogo de obrigações
let a = "-- 1/3: catálogo de obrigações do G-Click (" + cat.length + ")\n";
a += "insert into public.obrigacoes (nome, departamento_id, frequencia, meses_competencia, dia_vencimento, tipo_dia, meses_apos_competencia, ajuste_dia_nao_util, dias_meta_antes, dias_acao_antes, gera_multa, descricao, ativa) values\n";
a += cat
  .map(
    (o) =>
      `  (${q(o.nome)}, (select id from public.departamentos where nome = ${q(o.depto)}), ${q(o.freq)}, '{${o.mesesComp.join(",")}}', ${Math.min(31, Math.max(1, o.dia))}, ${q(o.tipo)}, ${Math.max(-2, Math.min(15, o.mesesApos))}, ${q(o.ajuste)}, ${Math.min(60, o.meta)}, ${Math.min(120, o.acao)}, ${!SEM_MULTA.test(o.nome)}, ${q(`Importada do G-Click (regra deduzida de ${o.tarefas} tarefas). Conferir.`)}, true)`,
  )
  .join(",\n");
a += "\non conflict (nome, departamento_id) do nothing;\n\n";
a += "-- obrigações de exemplo do seed (substituídas pelas reais)\n";
a += "update public.obrigacoes o set ativa = false\n where o.descricao = 'Regra inicial — conferir com a legislação vigente.'\n   and not exists (select 1 from public.cliente_obrigacoes co where co.obrigacao_id = o.id);\n\n";

// 2) perfil + vínculos
a += "-- 2/3: perfil dos clientes e vínculos com obrigações\n";
a += "create temporary table _perfil (insc text, sreg text, regime text, parts text[], obrs text[]) on commit drop;\n";
a +=
  "insert into _perfil values\n" +
  perfis
    .map((p) => {
      const obrs = p.obrigacoes.map((k) => {
        const o = catPorChave.get(k);
        return `${o.nome}|${o.depto}`;
      });
      return `  (${q(p.cli.insc ?? null)}, ${q(p.cli.sreg ?? null)}, ${q(p.regime)}, array[${p.parts.map(q).join(",")}]::text[], array[${obrs.map(q).join(",")}]::text[])`;
    })
    .join(",\n") +
  ";\n";
a += `create temporary table _pc on commit drop as
  select c.id as cliente_id, p.* from _perfil p
  join public.clientes c on (p.insc is not null and c.inscricao = p.insc) or (p.insc is null and c.tipo_inscricao = 'SREG' and c.apelido = p.sreg);
update public.clientes c set regime_tributario = pc.regime from _pc pc
 where c.id = pc.cliente_id and pc.regime is not null and (c.regime_tributario is null or c.regime_tributario = 'MEI');
insert into public.cliente_particularidades (cliente_id, particularidade_id)
  select pc.cliente_id, pt.id from _pc pc cross join lateral unnest(pc.parts) as u(nome) join public.particularidades pt on pt.nome = u.nome
on conflict do nothing;
insert into public.cliente_obrigacoes (cliente_id, obrigacao_id, ativa, observacao)
  select pc.cliente_id, o.id, true, 'Vínculo importado do G-Click'
  from _pc pc cross join lateral unnest(pc.obrs) as u(chave)
  join public.departamentos d on d.nome = split_part(u.chave, '|', 2)
  join public.obrigacoes o on o.nome = split_part(u.chave, '|', 1) and o.departamento_id = d.id
on conflict (cliente_id, obrigacao_id) do update set ativa = true;
select (select count(*) from _pc) as clientes_perfil, (select count(*) from public.cliente_obrigacoes) as vinculos,
       (select count(*) from public.obrigacoes where descricao like 'Importada do G-Click%') as obrigacoes_gclick;
`;
fs.writeFileSync(`${outDir}/t1_catalogo_perfis.sql`, a);

// 3) tarefas em lotes
const MES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const pad = (n) => String(n).padStart(2, "0");
function competencia(c, o, venc) {
  let m;
  if ((m = c.match(/^([A-Z]{3})\/(\d{4})$/))) return [`${m[2]}-${pad(MES.indexOf(m[1]) + 1)}-01`, null];
  if ((m = c.match(/^Trimestre (\d)\.0\/(\d{4})(?: \(Cota (\d)\))?$/))) return [`${m[2]}-${pad(+m[1] * 3)}-01`, m[3] ? +m[3] : null];
  if ((m = c.match(/^Semestre (\d)\.0\/(\d{4})$/))) return [`${m[2]}-${pad(+m[1] * 6)}-01`, null];
  if ((m = c.match(/^(\d{4})$/))) return [`${m[1]}-${pad(o.mesesComp[0] ?? 12)}-01`, null];
  if ((m = c.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) return [`${m[3]}-${m[2]}-${m[1]}`, null];
  return [venc, null]; // semanal: a própria data
}
const ESTADO = (s) => (/^Concluída|^Retificada/.test(s) ? "finalizada" : s === "Dispensada" ? "dispensada" : "aberta");
const linhas = [];
for (const r of rows) {
  const o = catPorChave.get(`${limpa(r.assunto)}|${r.depto}`);
  const k = cli.get(r.cliente);
  if (!o || !k) continue;
  const [comp, cota] = competencia(String(r.comp), o, r.venc);
  const est = ESTADO(r.status);
  linhas.push(
    `(${q(o.nome)},${q(o.depto)},${q(k.insc ?? null)},${q(k.sreg ?? null)},${q(comp)},${cota ?? "null"},${q(r.acao)},${q(r.meta)},${q(r.venc)},${est === "finalizada" ? q(r.conc ?? r.venc) : "null"},${q(est)},${r.status === "Pendente"})`,
  );
}
const LOTE = 3500;
const arquivos = [];
for (let i = 0; i < linhas.length; i += LOTE) {
  const f = `t2_tarefas_lote${pad(i / LOTE + 1)}.sql`;
  fs.writeFileSync(
    `${outDir}/${f}`,
    `-- lote ${i / LOTE + 1}: ${Math.min(LOTE, linhas.length - i)} tarefas\ninsert into public._import_tarefas (obrigacao, depto, insc, sreg, competencia, cota, acao, meta, venc, conclusao, estado, pendente) values\n${linhas.slice(i, i + LOTE).join(",\n")};\nselect count(*) as na_area_temporaria from public._import_tarefas;\n`,
  );
  arquivos.push(f);
}

// 4) transforma em tarefas
fs.writeFileSync(
  `${outDir}/t3_transformar.sql`,
  `-- 3/3: cria as tarefas a partir da área temporária
insert into public.tarefas (tipo, obrigacao_id, cliente_id, departamento_id, assunto, competencia, cota,
  data_acao, data_meta, data_vencimento, data_conclusao, data_finalizacao, estado, pendencia, gera_multa, origem)
select 'obrigacao', o.id, c.id, o.departamento_id,
       o.nome || case when i.cota is not null and o.nome not ilike '%cota%' then ' — COTA ' || i.cota else '' end,
       i.competencia, i.cota, i.acao, i.meta, i.venc,
       case when i.estado = 'finalizada' then (i.conclusao + time '12:00') at time zone 'America/Sao_Paulo' end,
       case when i.estado = 'finalizada' then (i.conclusao + time '12:00') at time zone 'America/Sao_Paulo' end,
       i.estado, case when i.pendente then 'Pendente no G-Click' end, o.gera_multa, 'gclick'
from public._import_tarefas i
join public.departamentos d on d.nome = i.depto
join public.obrigacoes o on o.nome = i.obrigacao and o.departamento_id = d.id
join public.clientes c on (i.insc is not null and c.inscricao = i.insc) or (i.insc is null and c.tipo_inscricao = 'SREG' and c.apelido = i.sreg)
on conflict do nothing;

select count(*) filter (where origem = 'gclick') as tarefas_importadas,
       count(*) filter (where origem = 'gclick' and estado = 'aberta') as abertas,
       count(*) filter (where origem = 'gclick' and estado = 'finalizada') as finalizadas,
       count(*) filter (where origem = 'gclick' and estado = 'dispensada') as dispensadas,
       (select count(*) from public._import_tarefas) as linhas_na_carga
from public.tarefas;
`,
);
console.log({ obrigacoes: cat.length, perfis: perfis.length, tarefas: linhas.length, lotes: arquivos.length, bytes: arquivos.map((f) => fs.statSync(`${outDir}/${f}`).size) });
