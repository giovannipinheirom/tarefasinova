-- =============================================================
-- Fase 2 — anexos, relatórios, geração automática mensal
-- Rode DEPOIS de 20261113000000_fase1.sql
-- =============================================================

-- ---------- ANEXOS ----------
alter table public.anexos
  add column if not exists atividade_id uuid references public.tarefa_atividades(id) on delete set null;
create index if not exists anexos_tarefa_idx on public.anexos (tarefa_id);

-- Bucket privado. Caminho dos arquivos: tarefas/<tarefa_id>/<arquivo>
insert into storage.buckets (id, name, public, file_size_limit)
values ('anexos', 'anexos', false, 26214400) -- 25 MB
on conflict (id) do nothing;

-- id da tarefa a partir do caminho do arquivo (nulo se o caminho não seguir o padrão)
create or replace function public.tarefa_do_caminho(p_nome text) returns uuid
language plpgsql immutable as $$
declare partes text[] := string_to_array(p_nome, '/');
begin
  if partes[1] <> 'tarefas' or array_length(partes, 1) < 3 then return null; end if;
  return partes[2]::uuid;
exception when others then
  return null;
end $$;

create or replace function public.pode_ver_tarefa_id(p_tarefa uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tarefas t where t.id = p_tarefa and public.pode_ver_tarefa(t))
$$;

create policy anexos_storage_leitura on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and public.pode_ver_tarefa_id(public.tarefa_do_caminho(name)));
create policy anexos_storage_envio on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and public.pode_ver_tarefa_id(public.tarefa_do_caminho(name)));
create policy anexos_storage_remocao on storage.objects for delete to authenticated
  using (bucket_id = 'anexos' and public.pode_ver_tarefa_id(public.tarefa_do_caminho(name)));

-- ---------- GERAÇÃO: separa a regra da verificação de admin ----------
-- Lógica interna (sem checagem), usada pelo admin e pelo agendamento.
create or replace function public._gerar_tarefas(p_competencia date, p_usuario uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  comp date := date_trunc('month', p_competencia)::date;
  r record;
  ncotas int;
  k int;
  venc date;
  nova uuid;
  total int := 0;
  resp uuid;
begin
  for r in
    select co.responsavel_exclusivo_id, c.id as cliente_id, c.uf, c.cidade, o
    from public.cliente_obrigacoes co
    join public.clientes c on c.id = co.cliente_id and c.status = 'ativo'
    join public.obrigacoes o on o.id = co.obrigacao_id and o.ativa
    where co.ativa
      and (co.inicio_competencia is null or co.inicio_competencia <= comp)
      and (co.fim_competencia is null or co.fim_competencia >= comp)
  loop
    continue when not public.obrigacao_na_competencia(r.o, comp);

    ncotas := case (r.o).frequencia when '2' then 2 when '3' then 3 else 1 end;
    resp := coalesce(r.responsavel_exclusivo_id,
                     (select usuario_id from public.cliente_responsaveis
                       where cliente_id = r.cliente_id and departamento_id = (r.o).departamento_id));

    for k in 1..ncotas loop
      venc := public.calcular_vencimento(r.o, comp, r.uf, r.cidade, k - 1);
      nova := null;

      insert into public.tarefas (
        tipo, obrigacao_id, cliente_id, departamento_id, assunto, competencia, cota,
        data_vencimento, data_meta, data_acao, responsavel_id, criador_id,
        gera_multa, exige_revisao, publicada_no_portal)
      values (
        'obrigacao', (r.o).id, r.cliente_id, (r.o).departamento_id,
        (r.o).nome || case when ncotas > 1 then ' — COTA ' || k else '' end,
        comp, case when ncotas > 1 then k end,
        venc,
        public.somar_dias_uteis(venc, -(r.o).dias_meta_antes, r.uf, r.cidade),
        venc - (r.o).dias_acao_antes,
        resp, p_usuario,
        (r.o).gera_multa, (r.o).exige_revisao, (r.o).publicar_no_portal)
      on conflict do nothing
      returning id into nova;

      if nova is not null then
        insert into public.tarefa_atividades (tarefa_id, ordem, tipo, titulo, obrigatoria)
        select nova, a.ordem, a.tipo, a.titulo, a.obrigatoria
        from public.obrigacao_atividades a where a.obrigacao_id = (r.o).id;

        insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
        values (nova, 'sistema',
                'Tarefa gerada ' || case when p_usuario is null then 'automaticamente ' else '' end
                || 'para a competência ' || to_char(comp, 'MM/YYYY'), p_usuario);
        total := total + 1;
      end if;
    end loop;
  end loop;
  return total;
end $$;

revoke all on function public._gerar_tarefas(date, uuid) from public, anon, authenticated;

-- Versão chamada pela tela (exige admin)
create or replace function public.gerar_tarefas(p_competencia date)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;
  return public._gerar_tarefas(p_competencia, auth.uid());
end $$;

-- Registro das execuções automáticas
create table if not exists public.geracoes (
  id bigint generated always as identity primary key,
  competencia date not null,
  tarefas_criadas int not null,
  origem text not null default 'automatica',
  executado_em timestamptz not null default now()
);
alter table public.geracoes enable row level security;
create policy geracoes_leitura on public.geracoes for select to authenticated using (public.usuario_ativo());

-- Gera a competência do mês anterior (fechamento). Roda no dia 1º.
create or replace function public.gerar_tarefas_automatico()
returns int language plpgsql security definer set search_path = public as $$
declare comp date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date;
        n int;
begin
  n := public._gerar_tarefas(comp, null);
  insert into public.geracoes (competencia, tarefas_criadas) values (comp, n);
  return n;
end $$;
revoke all on function public.gerar_tarefas_automatico() from public, anon, authenticated;

-- Agenda no pg_cron (dia 1º, 06:00 de Brasília = 09:00 UTC).
-- Se o pg_cron não estiver habilitado, a migração continua e mostra um aviso.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'gerar-tarefas-mensal';
  perform cron.schedule('gerar-tarefas-mensal', '0 9 1 * *', 'select public.gerar_tarefas_automatico()');
exception when others then
  raise notice 'pg_cron indisponível (%). Habilite em Database > Extensions e rode este bloco de novo.', sqlerrm;
end $$;

-- ---------- RELATÓRIOS (respeitam a RLS de quem consulta) ----------
create or replace function public.relatorio_produtividade(p_inicio date, p_fim date)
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
  group by u.id, u.nome
  order by 3 desc, 2
$$;

create or replace function public.relatorio_departamentos(p_inicio date, p_fim date)
returns table (
  departamento_id uuid, nome text,
  total bigint, no_prazo bigint, com_atraso bigint, abertas bigint, atrasadas bigint, dispensadas bigint
)
language sql stable security invoker set search_path = public as $$
  select d.id, d.nome,
    count(*),
    count(*) filter (where t.estado in ('concluida','finalizada')
                     and (t.data_vencimento is null or t.data_conclusao::date <= t.data_vencimento)),
    count(*) filter (where t.estado in ('concluida','finalizada') and t.data_conclusao::date > t.data_vencimento),
    count(*) filter (where t.estado = 'aberta'),
    count(*) filter (where t.estado = 'aberta' and t.data_vencimento < current_date),
    count(*) filter (where t.estado = 'dispensada')
  from public.tarefas t
  join public.departamentos d on d.id = t.departamento_id
  where t.data_vencimento between p_inicio and p_fim
  group by d.id, d.nome
  order by d.nome
$$;

-- Últimos N meses, pelo mês de vencimento
create or replace function public.performance_mensal(p_meses int default 6)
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
  group by m.mes
  order by m.mes
$$;

grant execute on function public.relatorio_produtividade(date, date) to authenticated;
grant execute on function public.relatorio_departamentos(date, date) to authenticated;
grant execute on function public.performance_mensal(int) to authenticated;
