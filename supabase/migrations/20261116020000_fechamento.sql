-- =============================================================
-- Fechamento do mês: % por departamento e por pessoa, ações em lote
-- Funções security invoker → respeitam a RLS de quem consulta.
-- "Feita" = concluída (em revisão), finalizada ou dispensada.
-- =============================================================

create or replace function public.fechamento_departamentos(p_competencia date)
returns table (
  departamento_id uuid, nome text,
  total bigint, feitas bigint, revisao bigint, atrasadas bigint,
  total_anterior bigint, feitas_anterior_mesmo_dia bigint
)
language sql stable security invoker set search_path = public as $$
  with comp as (
    select date_trunc('month', p_competencia)::date as atual,
           (date_trunc('month', p_competencia) - interval '1 month')::date as anterior
  ),
  t as (
    select t.departamento_id, t.estado, t.data_vencimento, t.data_conclusao, t.competencia, t.atualizado_em
    from public.tarefas t, comp
    where t.competencia in (comp.atual, comp.anterior)
  )
  select d.id, d.nome,
    count(*) filter (where t.competencia = c.atual),
    count(*) filter (where t.competencia = c.atual and t.estado in ('concluida','finalizada','dispensada')),
    count(*) filter (where t.competencia = c.atual and t.estado = 'concluida'),
    count(*) filter (where t.competencia = c.atual and t.estado = 'aberta' and t.data_vencimento < current_date),
    count(*) filter (where t.competencia = c.anterior),
    -- quanto do mês anterior já estava feito "neste mesmo dia" um mês atrás
    count(*) filter (where t.competencia = c.anterior and (
         (t.estado in ('concluida','finalizada') and t.data_conclusao <= (now() - interval '1 month'))
      or (t.estado = 'dispensada' and t.atualizado_em <= (now() - interval '1 month'))))
  from public.departamentos d
  cross join comp c
  join t on t.departamento_id = d.id
  group by d.id, d.nome
  order by d.nome
$$;

create or replace function public.fechamento_pessoas(p_competencia date, p_departamento uuid default null)
returns table (usuario_id uuid, nome text, total bigint, feitas bigint, atrasadas bigint)
language sql stable security invoker set search_path = public as $$
  select u.id, coalesce(u.nome, 'Sem responsável'),
    count(*),
    count(*) filter (where t.estado in ('concluida','finalizada','dispensada')),
    count(*) filter (where t.estado = 'aberta' and t.data_vencimento < current_date)
  from public.tarefas t
  left join public.usuarios u on u.id = t.responsavel_id
  where t.competencia = date_trunc('month', p_competencia)::date
    and (p_departamento is null or t.departamento_id = p_departamento)
  group by u.id, u.nome
  order by 4 desc, 2
$$;

-- Conclui várias tarefas; pula as que não pode (sem permissão ou checklist pendente)
create or replace function public.concluir_tarefas(p_ids uuid[])
returns table (concluidas int, puladas int)
language plpgsql security invoker set search_path = public as $$
declare i uuid; ok int := 0; pul int := 0;
begin
  foreach i in array p_ids loop
    begin
      if exists (select 1 from public.tarefas where id = i and estado = 'aberta') then
        perform public.concluir_tarefa(i);
        ok := ok + 1;
      else
        pul := pul + 1;
      end if;
    exception when others then
      pul := pul + 1;
    end;
  end loop;
  return query select ok, pul;
end $$;

create or replace function public.dispensar_tarefas(p_ids uuid[], p_justificativa text)
returns table (dispensadas int, puladas int)
language plpgsql security invoker set search_path = public as $$
declare i uuid; ok int := 0; pul int := 0;
begin
  if coalesce(trim(p_justificativa), '') = '' then raise exception 'Informe a justificativa'; end if;
  foreach i in array p_ids loop
    begin
      if exists (select 1 from public.tarefas where id = i and estado = 'aberta') then
        perform public.dispensar_tarefa(i, p_justificativa);
        ok := ok + 1;
      else
        pul := pul + 1;
      end if;
    exception when others then
      pul := pul + 1;
    end;
  end loop;
  return query select ok, pul;
end $$;

create or replace function public.reabrir_tarefas(p_ids uuid[])
returns int
language plpgsql security invoker set search_path = public as $$
declare i uuid; ok int := 0;
begin
  foreach i in array p_ids loop
    begin
      if exists (select 1 from public.tarefas where id = i and estado <> 'aberta') then
        perform public.reabrir_tarefa(i);
        ok := ok + 1;
      end if;
    exception when others then null;
    end;
  end loop;
  return ok;
end $$;

grant execute on function public.fechamento_departamentos(date) to authenticated;
grant execute on function public.fechamento_pessoas(date, uuid) to authenticated;
grant execute on function public.concluir_tarefas(uuid[]) to authenticated;
grant execute on function public.dispensar_tarefas(uuid[], text) to authenticated;
grant execute on function public.reabrir_tarefas(uuid[]) to authenticated;
