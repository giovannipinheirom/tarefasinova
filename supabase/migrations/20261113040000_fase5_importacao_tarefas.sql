-- =============================================================
-- Fase 5 — estrutura para importar o histórico de tarefas do G-Click
-- =============================================================

-- Departamentos que existem no G-Click do escritório
insert into public.departamentos (nome) values
  ('Conciliações'), ('Contas a Receber'), ('Contas a Pagar'), ('BPO Financeiro')
on conflict (nome) do nothing;

-- Benefícios (VT/VR/VA) vencem no mês ANTERIOR à competência
alter table public.obrigacoes drop constraint if exists obrigacoes_meses_apos_competencia_check;
alter table public.obrigacoes add constraint obrigacoes_meses_apos_competencia_check
  check (meses_apos_competencia between -2 and 15);

-- De onde veio a tarefa (ex.: 'gclick' para o histórico importado)
alter table public.tarefas add column if not exists origem text;
create index if not exists tarefas_cliente_idx on public.tarefas (cliente_id);

-- Obrigações diárias e semanais ainda não são geradas automaticamente
-- (a geração mensal criaria uma tarefa só por mês). Ficam com o histórico importado.
create or replace function public.obrigacao_na_competencia(p_obrigacao public.obrigacoes, p_competencia date)
returns boolean language sql immutable as $$
  select case
    when p_obrigacao.frequencia in ('E', 'D', 'L') then false
    when cardinality(p_obrigacao.meses_competencia) > 0
      then extract(month from p_competencia)::int = any(p_obrigacao.meses_competencia)
    when p_obrigacao.frequencia = 'M' then true
    when p_obrigacao.frequencia = 'B' then extract(month from p_competencia)::int % 2 = 0
    when p_obrigacao.frequencia in ('T','2','3') then extract(month from p_competencia)::int % 3 = 0
    when p_obrigacao.frequencia = '4' then extract(month from p_competencia)::int % 4 = 0
    when p_obrigacao.frequencia = 'S' then extract(month from p_competencia)::int in (6, 12)
    when p_obrigacao.frequencia = 'A' then extract(month from p_competencia)::int = 12
    else false
  end
$$;

-- Área temporária para a carga (sem acesso pela API: RLS ligada e sem políticas)
create table if not exists public._import_tarefas (
  obrigacao text not null,
  depto text not null,
  insc text,
  sreg text,
  competencia date,
  cota int,
  acao date,
  meta date,
  venc date,
  conclusao date,
  estado text not null,
  pendente boolean not null default false
);
alter table public._import_tarefas enable row level security;
