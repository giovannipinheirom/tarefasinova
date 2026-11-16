-- Resumo por empresa para os cards do Painel.
-- security invoker: respeita a RLS, então cada pessoa só conta as tarefas que pode ver.
create or replace function public.painel_empresas(p_departamentos uuid[] default null)
returns table (
  cliente_id uuid,
  nome text,
  regime text,
  atrasadas bigint,
  hoje bigint,
  semana bigint,
  abertas bigint,
  mes_total bigint,
  mes_feitas bigint,
  proximo_venc date,
  proximas jsonb
)
language sql stable security invoker set search_path = public as $$
  with t as (
    select t.id, t.cliente_id, t.assunto, t.estado, t.data_vencimento
    from public.tarefas t
    where t.cliente_id is not null
      and (p_departamentos is null or t.departamento_id = any (p_departamentos))
      and t.data_vencimento >= (current_date - interval '400 days')
  ),
  agg as (
    select cliente_id,
      count(*) filter (where estado = 'aberta' and data_vencimento < current_date) as atrasadas,
      count(*) filter (where estado = 'aberta' and data_vencimento = current_date) as hoje,
      count(*) filter (where estado = 'aberta' and data_vencimento > current_date and data_vencimento <= current_date + 7) as semana,
      count(*) filter (where estado in ('aberta', 'concluida')) as abertas,
      count(*) filter (where date_trunc('month', data_vencimento) = date_trunc('month', current_date)) as mes_total,
      count(*) filter (where date_trunc('month', data_vencimento) = date_trunc('month', current_date)
                         and estado in ('concluida', 'finalizada', 'dispensada')) as mes_feitas,
      min(data_vencimento) filter (where estado = 'aberta') as proximo_venc
    from t
    group by cliente_id
  )
  select a.cliente_id, coalesce(c.apelido, c.razao_social), c.regime_tributario,
         a.atrasadas, a.hoje, a.semana, a.abertas, a.mes_total, a.mes_feitas, a.proximo_venc,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', x.id, 'assunto', x.assunto, 'venc', x.data_vencimento)
                            order by x.data_vencimento)
           from (select id, assunto, data_vencimento from t
                 where t.cliente_id = a.cliente_id and t.estado = 'aberta'
                 order by data_vencimento limit 3) x
         ), '[]'::jsonb)
  from agg a
  join public.clientes c on c.id = a.cliente_id
  where a.abertas > 0 or a.mes_total > 0
$$;

grant execute on function public.painel_empresas(uuid[]) to authenticated;
