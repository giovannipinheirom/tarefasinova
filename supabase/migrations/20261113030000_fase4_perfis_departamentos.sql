-- =============================================================
-- Fase 4 — perfil do cliente, importação do G-Click e filtro por departamento
-- =============================================================

-- Status "suspenso" (existe no G-Click)
alter table public.clientes drop constraint if exists clientes_status_check;
alter table public.clientes add constraint clientes_status_check
  check (status in ('ativo','suspenso','inativo','prospect','encerrado'));

-- Origem do cadastro (para rastrear o que veio do G-Click)
alter table public.clientes add column if not exists origem text;

-- Particularidades que formam o PERFIL do cliente (regime × atividade, como no G-Click)
insert into public.particularidades (nome, descricao) values
  ('Comércio', 'Venda de mercadorias (ICMS)'),
  ('Indústria', 'Fabricação/industrialização (ICMS/IPI)'),
  ('Prestador de serviço', 'Prestação de serviços (ISS)'),
  ('Empregador doméstico', 'Pessoa física com empregado doméstico (eSocial Doméstico)'),
  ('Profissional liberal (PF)', 'Pessoa física com carnê-leão / livro-caixa (ex.: médico)')
on conflict (nome) do nothing;

-- Observação por cliente × obrigação (ex.: "cliente envia extrato até dia 5")
alter table public.cliente_obrigacoes add column if not exists observacao text;

-- Obrigações que o perfil do cliente sugere (regime + particularidades), estejam vinculadas ou não
create or replace function public.obrigacoes_sugeridas(p_cliente uuid)
returns setof uuid language sql stable security invoker set search_path = public as $$
  select o.id
  from public.obrigacoes o, public.clientes c
  where c.id = p_cliente and o.ativa and o.frequencia <> 'E'
    and (cardinality(o.regimes) > 0 or cardinality(o.particularidades_todas) > 0 or cardinality(o.particularidades_alguma) > 0)
    and (cardinality(o.regimes) = 0 or c.regime_tributario = any(o.regimes))
    and (cardinality(o.particularidades_todas) = 0 or o.particularidades_todas <@ array(
          select particularidade_id from public.cliente_particularidades cp where cp.cliente_id = c.id))
    and (cardinality(o.particularidades_alguma) = 0 or o.particularidades_alguma && array(
          select particularidade_id from public.cliente_particularidades cp where cp.cliente_id = c.id))
$$;
grant execute on function public.obrigacoes_sugeridas(uuid) to authenticated;

-- ---------- Relatórios com filtro opcional de departamento ----------
drop function if exists public.relatorio_produtividade(date, date);
create or replace function public.relatorio_produtividade(p_inicio date, p_fim date, p_departamento uuid default null)
returns table (
  usuario_id uuid, nome text,
  concluidas bigint, no_prazo bigint, com_atraso bigint,
  abertas bigint, atrasadas bigint, dispensadas bigint
)
language sql stable security invoker set search_path = public as $$
  select u.id, u.nome,
    count(*) filter (where t.estado in ('concluida','finalizada')),
    count(*) filter (where t.estado in ('concluida','finalizada')
                     and (t.data_vencimento is null or t.data_conclusao::date <= t.data_vencimento)),
    count(*) filter (where t.estado in ('concluida','finalizada') and t.data_conclusao::date > t.data_vencimento),
    count(*) filter (where t.estado = 'aberta'),
    count(*) filter (where t.estado = 'aberta' and t.data_vencimento < current_date),
    count(*) filter (where t.estado = 'dispensada')
  from public.tarefas t
  join public.usuarios u on u.id = coalesce(t.concluidor_id, t.responsavel_id)
  where t.data_vencimento between p_inicio and p_fim
    and (p_departamento is null or t.departamento_id = p_departamento)
  group by u.id, u.nome
  order by 3 desc, 2
$$;

drop function if exists public.performance_mensal(int);
create or replace function public.performance_mensal(p_meses int default 6, p_departamento uuid default null)
returns table (mes date, total bigint, no_prazo bigint, com_atraso bigint, pendentes bigint, dispensadas bigint)
language sql stable security invoker set search_path = public as $$
  with meses as (
    select generate_series(
      date_trunc('month', current_date) - make_interval(months => greatest(p_meses, 1) - 1),
      date_trunc('month', current_date), interval '1 month')::date as mes
  )
  select m.mes,
    count(t.id),
    count(t.id) filter (where t.estado in ('concluida','finalizada') and t.data_conclusao::date <= t.data_vencimento),
    count(t.id) filter (where t.estado in ('concluida','finalizada') and t.data_conclusao::date > t.data_vencimento),
    count(t.id) filter (where t.estado = 'aberta'),
    count(t.id) filter (where t.estado = 'dispensada')
  from meses m
  left join public.tarefas t
    on t.data_vencimento >= m.mes and t.data_vencimento < (m.mes + interval '1 month')
   and (p_departamento is null or t.departamento_id = p_departamento)
  group by m.mes
  order by m.mes
$$;

grant execute on function public.relatorio_produtividade(date, date, uuid) to authenticated;
grant execute on function public.performance_mensal(int, uuid) to authenticated;

-- Departamento "Pessoal" é o da folha: deixa isso explícito no nome
update public.departamentos set nome = 'Pessoal (Folha)' where nome = 'Pessoal';
