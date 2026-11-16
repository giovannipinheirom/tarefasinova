-- Resumo diário por e-mail e alerta de ritmo do fechamento.
-- Só o servidor (service_role, usado pela rota /api/cron/resumo) pode chamar estas funções.

-- Um registro por pessoa ativa que aceita receber o resumo e tem algo em aberto.
create or replace function public.resumo_diario(p_usuario uuid default null)
returns table (
  usuario_id uuid, nome text, email text,
  atrasadas bigint, hoje bigint, semana bigint, pendencias bigint, livres bigint,
  itens jsonb
)
language sql stable security definer set search_path = public as $$
  with minhas as (
    select t.*, coalesce(c.apelido, c.razao_social) as empresa
    from public.tarefas t
    left join public.clientes c on c.id = t.cliente_id
    where t.estado = 'aberta' and t.responsavel_id is not null
  )
  select u.id, u.nome, u.email,
    count(*) filter (where m.data_vencimento < current_date),
    count(*) filter (where m.data_vencimento = current_date),
    count(*) filter (where m.data_vencimento > current_date and m.data_vencimento <= current_date + 7),
    count(*) filter (where m.pendencia is not null),
    (select count(*) from public.tarefas l
       where l.estado = 'aberta' and l.responsavel_id is null
         and l.data_vencimento <= current_date + 7
         and l.departamento_id in (select ud.departamento_id from public.usuario_departamentos ud where ud.usuario_id = u.id)),
    coalesce((
      select jsonb_agg(x order by x->>'venc') from (
        select jsonb_build_object('assunto', m2.assunto, 'empresa', m2.empresa, 'venc', m2.data_vencimento, 'pendencia', m2.pendencia) as x
        from minhas m2
        where m2.responsavel_id = u.id and m2.data_vencimento <= current_date + 7
        order by m2.data_vencimento
        limit 20
      ) s
    ), '[]'::jsonb)
  from public.usuarios u
  join minhas m on m.responsavel_id = u.id
  where u.ativo and u.receber_resumo and (p_usuario is null or u.id = p_usuario)
  group by u.id, u.nome, u.email
$$;

-- Ritmo de cada departamento no mês: % do que vence no mês já feito até hoje,
-- comparado com o mesmo dia do mês anterior. Inclui o e-mail do supervisor.
create or replace function public.ritmo_departamentos()
returns table (
  departamento_id uuid, departamento text, supervisor text, supervisor_email text,
  total bigint, feitas bigint, pct numeric, total_ant bigint, feitas_ant bigint, pct_ant numeric
)
language sql stable security definer set search_path = public as $$
  with lim as (
    select date_trunc('month', current_date)::date as ini,
           (date_trunc('month', current_date) - interval '1 month')::date as ini_ant,
           -- mesmo "dia" do mês anterior (limitado ao fim dele)
           least((date_trunc('month', current_date) - interval '1 month')::date + (current_date - date_trunc('month', current_date)::date),
                 (date_trunc('month', current_date) - interval '1 day')::date) as corte_ant
  ),
  base as (
    select t.departamento_id,
      count(*) filter (where t.data_vencimento >= lim.ini and t.data_vencimento < lim.ini + interval '1 month') as total,
      count(*) filter (where t.data_vencimento >= lim.ini and t.data_vencimento < lim.ini + interval '1 month' and t.estado <> 'aberta') as feitas,
      count(*) filter (where t.data_vencimento >= lim.ini_ant and t.data_vencimento < lim.ini) as total_ant,
      count(*) filter (where t.data_vencimento >= lim.ini_ant and t.data_vencimento < lim.ini and t.estado <> 'aberta'
                         and coalesce(t.data_conclusao, t.data_finalizacao, t.atualizado_em)::date <= lim.corte_ant) as feitas_ant
    from public.tarefas t cross join lim
    where t.data_vencimento >= lim.ini_ant and t.data_vencimento < lim.ini + interval '1 month'
    group by t.departamento_id
  )
  select d.id, d.nome, s.nome, s.email, b.total, b.feitas,
    case when b.total > 0 then round(100.0 * b.feitas / b.total, 1) end,
    b.total_ant, b.feitas_ant,
    case when b.total_ant > 0 then round(100.0 * b.feitas_ant / b.total_ant, 1) end
  from base b
  join public.departamentos d on d.id = b.departamento_id and d.ativo
  left join public.usuarios s on s.id = d.supervisor_id and s.ativo
  order by d.nome
$$;

revoke all on function public.resumo_diario(uuid) from public, anon, authenticated;
revoke all on function public.ritmo_departamentos() from public, anon, authenticated;
grant execute on function public.resumo_diario(uuid) to service_role;
grant execute on function public.ritmo_departamentos() to service_role;

-- Registro dos envios (para mostrar o último envio em Configurações).
create table if not exists public.envios_resumo (
  id bigint generated always as identity primary key,
  executado_em timestamptz not null default now(),
  enviados int not null default 0,
  alertas int not null default 0,
  erro text
);
alter table public.envios_resumo enable row level security;
drop policy if exists envios_resumo_admin on public.envios_resumo;
create policy envios_resumo_admin on public.envios_resumo for select to authenticated using ((select public.eh_admin()));
