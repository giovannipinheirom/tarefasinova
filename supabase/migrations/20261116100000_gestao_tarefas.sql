-- Gestão de tarefas e obrigações: aplicar mudanças de uma obrigação às tarefas
-- já geradas, alterar vencimento em lote e gerar tarefas para empresas novas.

-- Atualiza as tarefas EM ABERTO de uma obrigação com a regra/nome/checklist atuais.
-- p_manter_prorrogadas: não mexe no vencimento de tarefas que já foram prorrogadas à mão.
create or replace function public.aplicar_obrigacao_tarefas(
  p_obrigacao uuid, p_datas boolean default true, p_nome boolean default true,
  p_checklist boolean default true, p_manter_prorrogadas boolean default true
) returns table (tarefas int, atividades int)
language plpgsql security definer set search_path = public as $$
declare
  o public.obrigacoes;
  r record;
  venc date;
  n_tar int := 0;
  n_atv int := 0;
  k int;
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;
  select * into o from public.obrigacoes where id = p_obrigacao;
  if o.id is null then raise exception 'Obrigação não encontrada'; end if;

  for r in
    select t.id, t.competencia, t.cota, c.uf, c.cidade,
           exists (select 1 from public.tarefa_andamentos a where a.tarefa_id = t.id and a.tipo = 'prorrogacao') as prorrogada
    from public.tarefas t
    left join public.clientes c on c.id = t.cliente_id
    where t.obrigacao_id = p_obrigacao and t.estado = 'aberta'
  loop
    if p_datas and r.competencia is not null and not (p_manter_prorrogadas and r.prorrogada) then
      venc := public.calcular_vencimento(o, r.competencia, r.uf, r.cidade, coalesce(r.cota, 1) - 1);
      update public.tarefas
         set data_vencimento = venc,
             data_meta = public.somar_dias_uteis(venc, -o.dias_meta_antes, r.uf, r.cidade),
             data_acao = venc - o.dias_acao_antes
       where id = r.id;
    end if;

    update public.tarefas
       set departamento_id = o.departamento_id,
           gera_multa = o.gera_multa,
           exige_revisao = o.exige_revisao,
           assunto = case when p_nome then o.nome || case when cota is not null then ' — COTA ' || cota else '' end else assunto end
     where id = r.id;

    if p_checklist then
      insert into public.tarefa_atividades (tarefa_id, ordem, tipo, titulo, obrigatoria)
      select r.id, a.ordem, a.tipo, a.titulo, a.obrigatoria
      from public.obrigacao_atividades a
      where a.obrigacao_id = p_obrigacao
        and not exists (select 1 from public.tarefa_atividades x where x.tarefa_id = r.id and lower(x.titulo) = lower(a.titulo));
      get diagnostics k = row_count;
      n_atv := n_atv + k;
    end if;

    insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
    values (r.id, 'sistema', 'Tarefa atualizada conforme as regras atuais da obrigação', auth.uid());
    n_tar := n_tar + 1;
  end loop;

  return query select n_tar, n_atv;
end $$;
grant execute on function public.aplicar_obrigacao_tarefas(uuid, boolean, boolean, boolean, boolean) to authenticated;

-- Vencimento em lote: define uma data (p_data) ou desloca N dias corridos (p_dias).
-- Meta e "aparece em" acompanham. Mesma permissão do "Prorrogar": quem vê todas
-- as tarefas ou é do departamento da tarefa.
create or replace function public.alterar_vencimento_lote(p_ids uuid[], p_data date default null, p_dias int default null, p_motivo text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.usuario_ativo() then raise exception 'Sem permissão'; end if;
  if p_data is null and coalesce(p_dias, 0) = 0 then raise exception 'Informe a nova data ou quantos dias'; end if;
  -- só as tarefas que a pessoa pode prorrogar
  p_ids := array(select t.id from public.tarefas t
                  where t.id = any (p_ids)
                    and (public.ve_todas_tarefas() or t.departamento_id in (select public.meus_departamentos())));

  insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
  select t.id, 'prorrogacao',
         'Vencimento alterado de ' || coalesce(to_char(t.data_vencimento, 'DD/MM/YYYY'), '—') || ' para '
         || to_char(coalesce(p_data, t.data_vencimento + p_dias), 'DD/MM/YYYY')
         || coalesce(' — ' || nullif(trim(p_motivo), ''), ''),
         auth.uid()
  from public.tarefas t
  where t.id = any (p_ids) and t.estado = 'aberta' and (p_data is not null or t.data_vencimento is not null);

  update public.tarefas t
     set data_vencimento = coalesce(p_data, t.data_vencimento + p_dias),
         data_meta = case when t.data_meta is null then null
                          when p_data is not null then least(t.data_meta + (p_data - t.data_vencimento), p_data)
                          else t.data_meta + p_dias end,
         data_acao = case when t.data_acao is null then null
                          when p_data is not null then t.data_acao + (p_data - t.data_vencimento)
                          else t.data_acao + p_dias end
   where t.id = any (p_ids) and t.estado = 'aberta' and (p_data is not null or t.data_vencimento is not null);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.alterar_vencimento_lote(uuid[], date, int, text) to authenticated;

-- Gera as tarefas de UMA obrigação numa competência, só para as empresas indicadas
-- (ou todas as vinculadas). Não recria o que já existe.
create or replace function public.gerar_tarefas_obrigacao(p_obrigacao uuid, p_competencia date, p_clientes uuid[] default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  comp date := date_trunc('month', p_competencia)::date;
  o public.obrigacoes;
  r record;
  ncotas int;
  k int;
  venc date;
  nova uuid;
  total int := 0;
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;
  select * into o from public.obrigacoes where id = p_obrigacao;
  if o.id is null or not o.ativa then raise exception 'Obrigação inexistente ou inativa'; end if;
  if not public.obrigacao_na_competencia(o, comp) then return 0; end if;
  ncotas := case o.frequencia when '2' then 2 when '3' then 3 else 1 end;

  for r in
    select co.responsavel_exclusivo_id, c.id as cliente_id, c.uf, c.cidade
    from public.cliente_obrigacoes co
    join public.clientes c on c.id = co.cliente_id and c.status = 'ativo'
    where co.obrigacao_id = p_obrigacao and co.ativa
      and (p_clientes is null or co.cliente_id = any (p_clientes))
      and (co.inicio_competencia is null or co.inicio_competencia <= comp)
      and (co.fim_competencia is null or co.fim_competencia >= comp)
  loop
    for k in 1..ncotas loop
      venc := public.calcular_vencimento(o, comp, r.uf, r.cidade, k - 1);
      insert into public.tarefas (
        tipo, obrigacao_id, cliente_id, departamento_id, assunto, competencia, cota,
        data_vencimento, data_meta, data_acao, responsavel_id, criador_id,
        gera_multa, exige_revisao, publicada_no_portal)
      values (
        'obrigacao', o.id, r.cliente_id, o.departamento_id,
        o.nome || case when ncotas > 1 then ' — COTA ' || k else '' end,
        comp, case when ncotas > 1 then k end,
        venc, public.somar_dias_uteis(venc, -o.dias_meta_antes, r.uf, r.cidade), venc - o.dias_acao_antes,
        coalesce(r.responsavel_exclusivo_id,
                 (select usuario_id from public.cliente_responsaveis where cliente_id = r.cliente_id and departamento_id = o.departamento_id)),
        auth.uid(), o.gera_multa, o.exige_revisao, o.publicar_no_portal)
      on conflict do nothing
      returning id into nova;

      if nova is not null then
        insert into public.tarefa_atividades (tarefa_id, ordem, tipo, titulo, obrigatoria)
        select nova, a.ordem, a.tipo, a.titulo, a.obrigatoria from public.obrigacao_atividades a where a.obrigacao_id = o.id;
        insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
        values (nova, 'sistema', 'Tarefa gerada manualmente para a competência ' || to_char(comp, 'MM/YYYY'), auth.uid());
        total := total + 1;
        nova := null;
      end if;
    end loop;
  end loop;
  return total;
end $$;
grant execute on function public.gerar_tarefas_obrigacao(uuid, date, uuid[]) to authenticated;
