-- Empresas de um departamento (que têm obrigação ativa nele) com o responsável atual
-- e quantas tarefas em aberto têm no departamento. security invoker → respeita a RLS.
create or replace function public.carteira_departamento(p_departamento uuid)
returns table (cliente_id uuid, nome text, regime text, usuario_id uuid, abertas bigint, atrasadas bigint)
language sql stable security invoker set search_path = public as $$
  with emp as (
    select distinct co.cliente_id
    from public.cliente_obrigacoes co
    join public.obrigacoes o on o.id = co.obrigacao_id and o.departamento_id = p_departamento and o.ativa
    where co.ativa
  ),
  tar as (
    select cliente_id,
           count(*) filter (where estado = 'aberta') as abertas,
           count(*) filter (where estado = 'aberta' and data_vencimento < current_date) as atrasadas
    from public.tarefas
    where departamento_id = p_departamento and estado = 'aberta'
    group by cliente_id
  )
  select c.id, coalesce(c.apelido, c.razao_social), c.regime_tributario, cr.usuario_id,
         coalesce(tar.abertas, 0), coalesce(tar.atrasadas, 0)
  from emp
  join public.clientes c on c.id = emp.cliente_id and c.status = 'ativo'
  left join public.cliente_responsaveis cr on cr.cliente_id = c.id and cr.departamento_id = p_departamento
  left join tar on tar.cliente_id = c.id
  order by 2
$$;
grant execute on function public.carteira_departamento(uuid) to authenticated;

-- Lista para a tela de conferência das obrigações, com o vencimento calculado
-- para a competência do mês anterior (exemplo) e o tamanho do checklist.
create or replace function public.obrigacoes_conferencia()
returns table (
  id uuid, nome text, departamento_id uuid, departamento text, frequencia char(1), meses_competencia int[],
  dia_vencimento int, tipo_dia text, meses_apos_competencia int, ajuste_dia_nao_util text,
  dias_meta_antes int, dias_acao_antes int, gera_multa boolean,
  conferida_em timestamptz, conferida_por text, exemplo_competencia date, exemplo_vencimento date,
  checklist bigint, clientes bigint
)
language sql stable security invoker set search_path = public as $$
  with comp as (select (date_trunc('month', current_date) - interval '1 month')::date as c)
  select o.id, o.nome, o.departamento_id, d.nome, o.frequencia, o.meses_competencia,
         o.dia_vencimento, o.tipo_dia, o.meses_apos_competencia, o.ajuste_dia_nao_util,
         o.dias_meta_antes, o.dias_acao_antes, o.gera_multa,
         o.conferida_em, u.nome, comp.c,
         case when o.frequencia in ('D','L','E') then null else public.calcular_vencimento(o, comp.c, null, null, 0) end,
         (select count(*) from public.obrigacao_atividades a where a.obrigacao_id = o.id),
         (select count(*) from public.cliente_obrigacoes co where co.obrigacao_id = o.id and co.ativa)
  from public.obrigacoes o
  cross join comp
  join public.departamentos d on d.id = o.departamento_id
  left join public.usuarios u on u.id = o.conferida_por
  where o.ativa
  order by d.nome, o.nome
$$;
grant execute on function public.obrigacoes_conferencia() to authenticated;
