-- =============================================================
-- 16/11/2026 — pedido do escritório:
-- 1) tirar as tarefas EM ABERTO com vencimento em dezembro/2026 (vieram do G-Click),
--    guardando cópia para poder desfazer;
-- 2) Fiscal: "Notas recebidas" e "Giss Online" obrigatórias para todas as empresas do Fiscal.
-- =============================================================

-- 1) Cópia de segurança (sem acesso pela API: RLS ligada e sem políticas)
create table if not exists public._backup_tarefas_dez2026 as
  select * from public.tarefas where false;
create table if not exists public._backup_atividades_dez2026 as
  select * from public.tarefa_atividades where false;
create table if not exists public._backup_andamentos_dez2026 as
  select * from public.tarefa_andamentos where false;
alter table public._backup_tarefas_dez2026 enable row level security;
alter table public._backup_atividades_dez2026 enable row level security;
alter table public._backup_andamentos_dez2026 enable row level security;

create temporary table _alvo on commit drop as
  select id from public.tarefas
  where estado = 'aberta' and data_vencimento between '2026-12-01' and '2026-12-31';

insert into public._backup_tarefas_dez2026 select t.* from public.tarefas t join _alvo a on a.id = t.id;
insert into public._backup_atividades_dez2026 select x.* from public.tarefa_atividades x join _alvo a on a.id = x.tarefa_id;
insert into public._backup_andamentos_dez2026 select x.* from public.tarefa_andamentos x join _alvo a on a.id = x.tarefa_id;
delete from public.tarefas t using _alvo a where t.id = a.id;

-- Para desfazer:
--   insert into public.tarefas select * from public._backup_tarefas_dez2026 on conflict do nothing;
--   (e o mesmo para tarefa_atividades / tarefa_andamentos)

-- 2) "Notas recebidas" no Fiscal (prazo inicial; ajuste em Obrigações)
insert into public.obrigacoes (nome, sigla, departamento_id, frequencia, dia_vencimento, tipo_dia,
  meses_apos_competencia, ajuste_dia_nao_util, dias_meta_antes, dias_acao_antes, gera_multa, descricao)
select 'Notas recebidas', 'NOTAS', d.id, 'M', 5, 'corrido', 1, 'postergar', 0, 5, false,
       'Recebimento/conferência das notas do mês. Obrigatória para todas as empresas do Fiscal. Prazo inicial: dia 5 do mês seguinte — ajuste se precisar.'
from public.departamentos d where d.nome = 'Fiscal'
on conflict (nome, departamento_id) do nothing;

-- Empresas do Fiscal = clientes ativos com alguma obrigação do Fiscal vinculada
insert into public.cliente_obrigacoes (cliente_id, obrigacao_id, ativa, observacao)
select distinct co.cliente_id, o2.id, true, 'Obrigatória no Fiscal'
from public.cliente_obrigacoes co
join public.obrigacoes o on o.id = co.obrigacao_id
join public.departamentos d on d.id = o.departamento_id and d.nome = 'Fiscal'
join public.clientes c on c.id = co.cliente_id and c.status = 'ativo'
join public.obrigacoes o2 on o2.departamento_id = d.id and o2.nome in ('Notas recebidas', 'Giss Online')
where co.ativa
on conflict (cliente_id, obrigacao_id) do update set ativa = true;

-- Gera as duas na competência em fechamento (10/2026), sem duplicar as que já existem
do $$
declare r record; venc date; comp date := '2026-10-01';
begin
  for r in
    select co.cliente_id, co.responsavel_exclusivo_id, c.uf, c.cidade, o
    from public.cliente_obrigacoes co
    join public.clientes c on c.id = co.cliente_id and c.status = 'ativo'
    join public.obrigacoes o on o.id = co.obrigacao_id
    join public.departamentos d on d.id = o.departamento_id and d.nome = 'Fiscal'
    where co.ativa and o.nome in ('Notas recebidas', 'Giss Online')
  loop
    venc := public.calcular_vencimento(r.o, comp, r.uf, r.cidade, 0);
    insert into public.tarefas (tipo, obrigacao_id, cliente_id, departamento_id, assunto, competencia,
      data_vencimento, data_meta, data_acao, responsavel_id, gera_multa)
    values ('obrigacao', (r.o).id, r.cliente_id, (r.o).departamento_id, (r.o).nome, comp,
      venc, public.somar_dias_uteis(venc, -(r.o).dias_meta_antes, r.uf, r.cidade), venc - (r.o).dias_acao_antes,
      coalesce(r.responsavel_exclusivo_id, (select usuario_id from public.cliente_responsaveis
                where cliente_id = r.cliente_id and departamento_id = (r.o).departamento_id)),
      (r.o).gera_multa)
    on conflict do nothing;
  end loop;
end $$;

select (select count(*) from public._backup_tarefas_dez2026) as copiadas_e_apagadas,
       (select count(*) from public.tarefas where estado = 'aberta' and data_vencimento between '2026-12-01' and '2026-12-31') as abertas_dez_restantes,
       (select count(*) from public.cliente_obrigacoes co join public.obrigacoes o on o.id = co.obrigacao_id where o.nome = 'Notas recebidas') as vinculos_notas,
       (select count(*) from public.cliente_obrigacoes co join public.obrigacoes o on o.id = co.obrigacao_id where o.nome = 'Giss Online') as vinculos_giss,
       (select count(*) from public.tarefas t join public.obrigacoes o on o.id = t.obrigacao_id where o.nome = 'Notas recebidas' and t.competencia = '2026-10-01') as tarefas_notas_10,
       (select count(*) from public.tarefas t join public.obrigacoes o on o.id = t.obrigacao_id where o.nome = 'Giss Online' and t.competencia = '2026-10-01') as tarefas_giss_10;
