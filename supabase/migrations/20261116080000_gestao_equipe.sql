-- Gestão da equipe: carga de trabalho por pessoa e repasse de tarefas/carteira.

-- Uma linha por usuário com departamentos, carteira e carga de tarefas.
-- security invoker: quem não é admin só conta as tarefas que pode ver.
create or replace function public.gestao_equipe()
returns table (
  id uuid, nome text, email text, admin boolean, ativo boolean, cargo text, ultimo_login timestamptz,
  receber_resumo boolean, departamentos text[], departamento_ids uuid[], supervisiona text[],
  empresas bigint, abertas bigint, atrasadas bigint, hoje bigint, semana bigint, pendencias bigint, feitas_mes bigint
)
language sql stable security invoker set search_path = public as $$
  with carga as (
    select t.responsavel_id as uid,
      count(*) filter (where t.estado = 'aberta') as abertas,
      count(*) filter (where t.estado = 'aberta' and t.data_vencimento < current_date) as atrasadas,
      count(*) filter (where t.estado = 'aberta' and t.data_vencimento = current_date) as hoje,
      count(*) filter (where t.estado = 'aberta' and t.data_vencimento > current_date and t.data_vencimento <= current_date + 7) as semana,
      count(*) filter (where t.estado = 'aberta' and t.pendencia is not null) as pendencias,
      count(*) filter (where t.estado <> 'aberta' and coalesce(t.data_conclusao, t.data_finalizacao) >= date_trunc('month', current_date)) as feitas_mes
    from public.tarefas t
    where t.responsavel_id is not null
    group by t.responsavel_id
  )
  select u.id, u.nome, u.email, u.admin, u.ativo, cg.nome, u.ultimo_login, u.receber_resumo,
    coalesce((select array_agg(d.nome order by d.nome) from public.usuario_departamentos ud join public.departamentos d on d.id = ud.departamento_id where ud.usuario_id = u.id), '{}'),
    coalesce((select array_agg(ud.departamento_id) from public.usuario_departamentos ud where ud.usuario_id = u.id), '{}'),
    coalesce((select array_agg(d.nome order by d.nome) from public.departamentos d where d.supervisor_id = u.id and d.ativo), '{}'),
    (select count(*) from public.cliente_responsaveis cr where cr.usuario_id = u.id),
    coalesce(c.abertas, 0), coalesce(c.atrasadas, 0), coalesce(c.hoje, 0), coalesce(c.semana, 0),
    coalesce(c.pendencias, 0), coalesce(c.feitas_mes, 0)
  from public.usuarios u
  left join public.cargos cg on cg.id = u.cargo_id
  left join carga c on c.uid = u.id
  order by u.ativo, u.nome
$$;
grant execute on function public.gestao_equipe() to authenticated;

-- Repassa as tarefas em aberto (e, se pedido, a carteira de empresas) de uma pessoa
-- para outra — ou deixa sem responsável quando p_para é nulo. Opcionalmente só de um departamento.
create or replace function public.repassar_usuario(p_de uuid, p_para uuid, p_departamento uuid default null, p_carteira boolean default true)
returns table (tarefas int, empresas int)
language plpgsql security invoker set search_path = public as $$
declare n_tar int := 0; n_emp int := 0;
begin
  if not (select public.eh_admin()) then raise exception 'Apenas administradores'; end if;
  if p_de = p_para then raise exception 'Escolha outra pessoa'; end if;

  update public.tarefas set responsavel_id = p_para
   where responsavel_id = p_de and estado in ('aberta', 'concluida')
     and (p_departamento is null or departamento_id = p_departamento);
  get diagnostics n_tar = row_count;

  if p_carteira then
    if p_para is null then
      delete from public.cliente_responsaveis
       where usuario_id = p_de and (p_departamento is null or departamento_id = p_departamento);
    else
      update public.cliente_responsaveis set usuario_id = p_para
       where usuario_id = p_de and (p_departamento is null or departamento_id = p_departamento);
    end if;
    get diagnostics n_emp = row_count;
  end if;

  return query select n_tar, n_emp;
end $$;
grant execute on function public.repassar_usuario(uuid, uuid, uuid, boolean) to authenticated;
