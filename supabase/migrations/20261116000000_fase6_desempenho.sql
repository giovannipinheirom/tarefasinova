-- =============================================================
-- Fase 6 — desempenho
-- As políticas de RLS chamavam funções de permissão UMA VEZ POR LINHA.
-- Com ~20 mil tarefas, uma contagem levava 1,2 s. Envolvendo as chamadas
-- em (select ...) o Postgres calcula uma vez por consulta (InitPlan): ~3 ms.
-- A regra de quem vê o quê não muda.
-- =============================================================

-- ---------- TAREFAS ----------
-- Tarefas em que o usuário é convidado. Security definer para ler tarefa_convidados sem
-- passar pela RLS dela (que consulta tarefas → evitaria recursão infinita).
create or replace function public.minhas_tarefas_convidado() returns setof uuid
language sql stable security definer set search_path = public as $$
  select tarefa_id from public.tarefa_convidados where usuario_id = auth.uid()
$$;

drop policy if exists tarefas_leitura on public.tarefas;
drop policy if exists tarefas_insercao on public.tarefas;
drop policy if exists tarefas_edicao on public.tarefas;
drop policy if exists tarefas_exclusao on public.tarefas;

create policy tarefas_leitura on public.tarefas for select to authenticated
using (
  (select public.usuario_ativo()) and (
       (select public.ve_todas_tarefas())
    or departamento_id in (select public.meus_departamentos())
    or responsavel_id = (select auth.uid())
    or criador_id = (select auth.uid())
    or id in (select public.minhas_tarefas_convidado())
  )
);

create policy tarefas_insercao on public.tarefas for insert to authenticated
with check ((select public.eh_admin()) or departamento_id in (select public.meus_departamentos()));

create policy tarefas_edicao on public.tarefas for update to authenticated
using (
  (select public.usuario_ativo()) and (
       (select public.ve_todas_tarefas())
    or departamento_id in (select public.meus_departamentos())
    or responsavel_id = (select auth.uid())
    or criador_id = (select auth.uid())
    or id in (select public.minhas_tarefas_convidado())
  )
)
with check (
  (select public.usuario_ativo()) and (
       (select public.ve_todas_tarefas())
    or departamento_id in (select public.meus_departamentos())
    or responsavel_id = (select auth.uid())
    or criador_id = (select auth.uid())
  )
);

create policy tarefas_exclusao on public.tarefas for delete to authenticated
using ((select public.eh_admin()));

-- ---------- CADASTROS: leitura pela equipe ativa, escrita pelo admin ----------
do $$
declare t text;
begin
  foreach t in array array['cargos','departamentos','usuario_departamentos','status_complementares',
    'particularidades','grupos_clientes','clientes','cliente_contatos','cliente_grupos',
    'cliente_particularidades','cliente_responsaveis','obrigacoes','obrigacao_atividades',
    'cliente_obrigacoes','feriados']
  loop
    execute format('drop policy if exists "%1$s_leitura" on public.%1$I', t);
    execute format('drop policy if exists "%1$s_admin" on public.%1$I', t);
    execute format('create policy "%1$s_leitura" on public.%1$I for select to authenticated using ((select public.usuario_ativo()))', t);
    execute format('create policy "%1$s_admin" on public.%1$I for all to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()))', t);
  end loop;
end $$;

drop policy if exists cliente_contatos_equipe on public.cliente_contatos;
create policy cliente_contatos_equipe on public.cliente_contatos for all to authenticated
  using ((select public.usuario_ativo())) with check ((select public.usuario_ativo()));

-- ---------- USUÁRIOS ----------
drop policy if exists usuarios_leitura on public.usuarios;
drop policy if exists usuarios_admin on public.usuarios;
create policy usuarios_leitura on public.usuarios for select to authenticated
  using ((select public.usuario_ativo()) or id = (select auth.uid()));
create policy usuarios_admin on public.usuarios for all to authenticated
  using ((select public.eh_admin())) with check ((select public.eh_admin()));

-- ---------- DEMAIS TABELAS ----------
drop policy if exists auditoria_admin on public.auditoria;
create policy auditoria_admin on public.auditoria for select to authenticated using ((select public.eh_admin()));

drop policy if exists configuracoes_leitura on public.configuracoes;
drop policy if exists configuracoes_admin on public.configuracoes;
create policy configuracoes_leitura on public.configuracoes for select to authenticated using ((select public.usuario_ativo()));
create policy configuracoes_admin on public.configuracoes for update to authenticated
  using ((select public.eh_admin())) with check ((select public.eh_admin()));

drop policy if exists portal_links_equipe on public.portal_links;
create policy portal_links_equipe on public.portal_links for all to authenticated
  using ((select public.usuario_ativo())) with check ((select public.usuario_ativo()));

drop policy if exists categorias_tempo_leitura on public.categorias_tempo;
drop policy if exists categorias_tempo_admin on public.categorias_tempo;
create policy categorias_tempo_leitura on public.categorias_tempo for select to authenticated using ((select public.usuario_ativo()));
create policy categorias_tempo_admin on public.categorias_tempo for all to authenticated
  using ((select public.eh_admin())) with check ((select public.eh_admin()));

drop policy if exists apontamentos_leitura on public.apontamentos;
drop policy if exists apontamentos_proprio on public.apontamentos;
drop policy if exists apontamentos_remocao on public.apontamentos;
create policy apontamentos_leitura on public.apontamentos for select to authenticated
  using (usuario_id = (select auth.uid()) or (select public.ve_todas_tarefas()));
create policy apontamentos_proprio on public.apontamentos for insert to authenticated
  with check (usuario_id = (select auth.uid()) and (select public.usuario_ativo()));
create policy apontamentos_remocao on public.apontamentos for delete to authenticated
  using (usuario_id = (select auth.uid()) or (select public.eh_admin()));

drop policy if exists geracoes_leitura on public.geracoes;
create policy geracoes_leitura on public.geracoes for select to authenticated using ((select public.usuario_ativo()));

-- Tabelas-filhas da tarefa: a checagem é por tarefa (poucas linhas por consulta).
drop policy if exists andamentos_insercao on public.tarefa_andamentos;
create policy andamentos_insercao on public.tarefa_andamentos for insert to authenticated
  with check (usuario_id = (select auth.uid()) and tipo = 'usuario' and public.pode_ver_tarefa_id(tarefa_id));

-- ---------- ÍNDICES para as consultas mais usadas ----------
create index if not exists tarefas_depto_estado_venc_idx on public.tarefas (departamento_id, estado, data_vencimento);
create index if not exists tarefas_resp_estado_venc_idx on public.tarefas (responsavel_id, estado, data_vencimento);
create index if not exists tarefas_estado_venc_idx on public.tarefas (estado, data_vencimento);
create index if not exists tarefas_competencia_idx on public.tarefas (competencia);
create index if not exists tarefas_obrigacao_idx on public.tarefas (obrigacao_id);
create index if not exists tarefa_atividades_tarefa_idx on public.tarefa_atividades (tarefa_id);
create index if not exists tarefa_andamentos_tarefa_idx on public.tarefa_andamentos (tarefa_id, criado_em desc);
create index if not exists tarefa_convidados_usuario_idx on public.tarefa_convidados (usuario_id);
create index if not exists cliente_obrigacoes_obrigacao_idx on public.cliente_obrigacoes (obrigacao_id);
create index if not exists cliente_particularidades_part_idx on public.cliente_particularidades (particularidade_id);
create index if not exists cliente_responsaveis_usuario_idx on public.cliente_responsaveis (usuario_id);
create index if not exists cliente_contatos_cliente_idx on public.cliente_contatos (cliente_id);
create index if not exists anexos_cliente_idx on public.anexos (cliente_id);
create index if not exists apontamentos_data_idx on public.apontamentos (data);
create index if not exists portal_links_tarefa_idx on public.portal_links (tarefa_id);
create index if not exists usuario_departamentos_depto_idx on public.usuario_departamentos (departamento_id);

analyze public.tarefas;
analyze public.clientes;
analyze public.cliente_obrigacoes;
