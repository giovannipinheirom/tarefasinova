-- Banco completo para um projeto Supabase novo: todas as migrations em ordem + seed.
-- Antes: ative pg_cron em Database > Extensions. Cole tudo no SQL Editor e clique em Run.

-- ===== migrations/20261113000000_fase1.sql
-- =============================================================
-- Fase 1 — sistema de rotina do escritório contábil
-- Ver docs/modelo-de-dados.md
-- =============================================================

create extension if not exists pgcrypto;

-- ---------- utilidades ----------
create or replace function public.tg_atualizado_em() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

-- =============================================================
-- EQUIPE
-- =============================================================
create table public.cargos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  inicio_expediente time,
  fim_expediente time,
  pode_acessar_sabado boolean not null default false,
  pode_acessar_domingo boolean not null default false,
  criado_em timestamptz not null default now()
);

create table public.usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  apelido text,
  email text not null unique,
  telefone text,
  nascimento date,
  cargo_id uuid references public.cargos(id) on delete set null,
  supervisor_id uuid references public.usuarios(id) on delete set null,
  admin boolean not null default false,
  ativo boolean not null default true,
  foto_url text,
  ultimo_login timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger usuarios_atualizado before update on public.usuarios
  for each row execute function public.tg_atualizado_em();

create table public.departamentos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  supervisor_id uuid references public.usuarios(id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.usuario_departamentos (
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  departamento_id uuid not null references public.departamentos(id) on delete cascade,
  pode_acessar_todas_tarefas boolean not null default false,
  pode_dispensar_obrigacoes boolean not null default false,
  pode_abrir_esporadicas boolean not null default false,
  pode_autorizar_solicitacoes boolean not null default false,
  pode_definir_responsavel boolean not null default false,
  primary key (usuario_id, departamento_id)
);

-- Cria o perfil quando alguém se cadastra no Auth. O primeiro usuário vira admin.
create or replace function public.tg_novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- O primeiro usuário é admin e já entra ativo; os demais aguardam aprovação de um admin.
  insert into public.usuarios (id, nome, email, admin, ativo)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)),
    new.email,
    not exists (select 1 from public.usuarios),
    not exists (select 1 from public.usuarios)
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.tg_novo_usuario();

-- ---------- helpers de permissão (usados nas policies) ----------
create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select admin from public.usuarios where id = auth.uid() and ativo), false)
$$;

create or replace function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ativo from public.usuarios where id = auth.uid()), false)
$$;

create or replace function public.meus_departamentos() returns setof uuid
language sql stable security definer set search_path = public as $$
  select departamento_id from public.usuario_departamentos where usuario_id = auth.uid()
$$;

create or replace function public.ve_todas_tarefas() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or exists (
    select 1 from public.usuario_departamentos
    where usuario_id = auth.uid() and pode_acessar_todas_tarefas
  )
$$;

create or replace function public.tem_permissao_depto(p_depto uuid, p_permissao text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare ok boolean;
begin
  if public.eh_admin() then return true; end if;
  execute format(
    'select coalesce(bool_or(%I), false) from public.usuario_departamentos where usuario_id = $1 and departamento_id = $2',
    p_permissao
  ) into ok using auth.uid(), p_depto;
  return ok;
end $$;

-- =============================================================
-- CLIENTES
-- =============================================================
create table public.status_complementares (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique
);

create table public.particularidades (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  descricao text
);

create table public.grupos_clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  tipo_inscricao text not null default 'CNPJ'
    check (tipo_inscricao in ('CNPJ','CPF','CEI','SREG')),
  inscricao text,
  razao_social text not null,
  apelido text,
  codigo_sistema text,
  tipo_cliente text,
  status text not null default 'ativo'
    check (status in ('ativo','inativo','prospect','encerrado')),
  status_complementar_id uuid references public.status_complementares(id) on delete set null,
  regime_tributario text
    check (regime_tributario in ('MEI','SIMPLES','PRESUMIDO','REAL','IMUNE_ISENTA','PF','OUTRO')),
  data_inicio date,
  data_fim date,
  data_nascimento date,
  honorario numeric(12,2),
  responsavel_legal_nome text,
  responsavel_legal_inscricao text,
  cep text, rua text, numero text, complemento text, bairro text, cidade text, uf char(2),
  pais text default 'Brasil',
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (tipo_inscricao, inscricao)
);
create trigger clientes_atualizado before update on public.clientes
  for each row execute function public.tg_atualizado_em();
create index clientes_nome_idx on public.clientes (lower(razao_social));

create table public.cliente_contatos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  nome text not null,
  email text,
  telefone text,
  whatsapp text,
  categorias text[] not null default '{}',
  criado_em timestamptz not null default now()
);

create table public.cliente_grupos (
  cliente_id uuid references public.clientes(id) on delete cascade,
  grupo_id uuid references public.grupos_clientes(id) on delete cascade,
  primary key (cliente_id, grupo_id)
);

create table public.cliente_particularidades (
  cliente_id uuid references public.clientes(id) on delete cascade,
  particularidade_id uuid references public.particularidades(id) on delete cascade,
  primary key (cliente_id, particularidade_id)
);

create table public.cliente_responsaveis (
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  departamento_id uuid not null references public.departamentos(id) on delete cascade,
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  primary key (cliente_id, departamento_id)
);

-- =============================================================
-- OBRIGAÇÕES (modelos)
-- =============================================================
create table public.obrigacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  sigla text,
  descricao text,
  departamento_id uuid not null references public.departamentos(id),
  -- D Diário, L Semanal, M Mensal, B Bimestral, T Trimestral, 2/3 Trimestral em cotas,
  -- 4 Quadrimestral, S Semestral, A Anual, E Esporádica
  frequencia char(1) not null default 'M'
    check (frequencia in ('D','L','M','B','T','2','3','4','S','A','E')),
  -- meses de competência que geram tarefa (vazio = todos, para M)
  meses_competencia int[] not null default '{}',
  -- regra de vencimento
  dia_vencimento int not null default 20 check (dia_vencimento between 1 and 31),
  tipo_dia text not null default 'corrido' check (tipo_dia in ('corrido','util')),
  meses_apos_competencia int not null default 1 check (meses_apos_competencia between 0 and 15),
  permite_sabado boolean not null default false,
  permite_domingo boolean not null default false,
  permite_feriado boolean not null default false,
  ajuste_dia_nao_util text not null default 'antecipar' check (ajuste_dia_nao_util in ('antecipar','postergar')),
  dias_meta_antes int not null default 2 check (dias_meta_antes >= 0),
  dias_acao_antes int not null default 10 check (dias_acao_antes >= 0),
  gera_multa boolean not null default true,
  exige_revisao boolean not null default false,
  tempo_estimado_min int,
  publicar_no_portal boolean not null default false,
  -- aplicabilidade automática
  regimes text[] not null default '{}',
  particularidades_todas uuid[] not null default '{}',
  particularidades_alguma uuid[] not null default '{}',
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (nome, departamento_id)
);
create trigger obrigacoes_atualizado before update on public.obrigacoes
  for each row execute function public.tg_atualizado_em();

create table public.obrigacao_atividades (
  id uuid primary key default gen_random_uuid(),
  obrigacao_id uuid not null references public.obrigacoes(id) on delete cascade,
  ordem int not null default 0,
  -- Z avulso, C checklist, A arquivo, V arquivo validado, N vários arquivos, D guia/DARF,
  -- P pdf, E e-mail, S etapa, B inteiro, F decimal, G texto
  tipo char(1) not null default 'C'
    check (tipo in ('Z','C','A','V','H','N','D','P','E','W','S','B','F','G')),
  titulo text not null,
  obrigatoria boolean not null default true
);

create table public.cliente_obrigacoes (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  obrigacao_id uuid not null references public.obrigacoes(id) on delete cascade,
  responsavel_exclusivo_id uuid references public.usuarios(id) on delete set null,
  ativa boolean not null default true,
  inicio_competencia date,
  fim_competencia date,
  criado_em timestamptz not null default now(),
  unique (cliente_id, obrigacao_id)
);

create table public.feriados (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  nome text not null,
  abrangencia text not null default 'nacional' check (abrangencia in ('nacional','estadual','municipal')),
  uf char(2),
  cidade text,
  -- nulls not distinct: feriado nacional (uf/cidade nulos) não pode duplicar
  constraint feriados_unicos unique nulls not distinct (data, abrangencia, uf, cidade)
);

-- =============================================================
-- TAREFAS
-- =============================================================
create table public.tarefas (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  tipo text not null default 'obrigacao' check (tipo in ('obrigacao','solicitacao')),
  obrigacao_id uuid references public.obrigacoes(id) on delete set null,
  cliente_id uuid references public.clientes(id) on delete cascade,
  departamento_id uuid not null references public.departamentos(id),
  assunto text not null,
  descricao text,
  competencia date,
  cota int,
  data_acao date,
  data_meta date,
  data_vencimento date,
  data_conclusao timestamptz,
  data_finalizacao timestamptz,
  estado text not null default 'aberta'
    check (estado in ('aberta','concluida','finalizada','dispensada')),
  status_solicitacao text
    check (status_solicitacao in ('solicitado','iniciado','aguardando_resposta','impedimento','concluido')),
  criador_id uuid references public.usuarios(id) on delete set null,
  responsavel_id uuid references public.usuarios(id) on delete set null,
  autorizador_id uuid references public.usuarios(id) on delete set null,
  concluidor_id uuid references public.usuarios(id) on delete set null,
  finalizador_id uuid references public.usuarios(id) on delete set null,
  pendencia text,
  justificativa_dispensa text,
  tarefa_vinculada_id uuid references public.tarefas(id) on delete set null,
  gera_multa boolean not null default false,
  exige_revisao boolean not null default false,
  publicada_no_portal boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger tarefas_atualizado before update on public.tarefas
  for each row execute function public.tg_atualizado_em();
-- impede gerar a mesma obrigação duas vezes para o mesmo cliente/competência/cota
create unique index tarefas_unica_geracao
  on public.tarefas (obrigacao_id, cliente_id, competencia, coalesce(cota, 0))
  where obrigacao_id is not null;
create index tarefas_venc_idx on public.tarefas (data_vencimento) where estado = 'aberta';
create index tarefas_resp_idx on public.tarefas (responsavel_id);
create index tarefas_depto_idx on public.tarefas (departamento_id);

create table public.tarefa_convidados (
  tarefa_id uuid references public.tarefas(id) on delete cascade,
  usuario_id uuid references public.usuarios(id) on delete cascade,
  primary key (tarefa_id, usuario_id)
);

create table public.tarefa_atividades (
  id uuid primary key default gen_random_uuid(),
  tarefa_id uuid not null references public.tarefas(id) on delete cascade,
  ordem int not null default 0,
  tipo char(1) not null default 'C',
  titulo text not null,
  obrigatoria boolean not null default true,
  feita boolean not null default false,
  valor_texto text,
  valor_numero numeric,
  arquivo_path text,
  feita_por uuid references public.usuarios(id) on delete set null,
  feita_em timestamptz
);

create table public.tarefa_andamentos (
  id uuid primary key default gen_random_uuid(),
  tarefa_id uuid not null references public.tarefas(id) on delete cascade,
  tipo text not null default 'usuario'
    check (tipo in ('usuario','cliente','sistema','arquivo','email','prorrogacao','dispensa')),
  texto text not null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  criado_em timestamptz not null default now()
);

create table public.anexos (
  id uuid primary key default gen_random_uuid(),
  tarefa_id uuid references public.tarefas(id) on delete cascade,
  cliente_id uuid references public.clientes(id) on delete cascade,
  nome text not null,
  storage_path text not null,
  tamanho bigint,
  mime text,
  enviado_por uuid references public.usuarios(id) on delete set null,
  enviado_pelo_cliente boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Situação calculada (painel) ---------------------------------
create or replace view public.tarefas_situacao with (security_invoker = true) as
select t.*,
  case
    when t.estado in ('dispensada','finalizada','concluida') then t.estado
    when t.data_vencimento is not null and t.data_vencimento < current_date then 'atrasada'
    when t.data_meta is not null and t.data_meta < current_date then 'atencao'
    when t.data_acao is not null and t.data_acao <= current_date then 'acao'
    else 'aberta'
  end as situacao,
  (t.data_conclusao is not null and t.data_vencimento is not null
     and t.data_conclusao::date > t.data_vencimento) as concluida_com_atraso
from public.tarefas t;

-- =============================================================
-- AUDITORIA
-- =============================================================
create table public.auditoria (
  id bigint generated always as identity primary key,
  usuario_id uuid,
  entidade text not null,
  entidade_id text,
  acao text not null check (acao in ('criar','editar','remover')),
  antes jsonb,
  depois jsonb,
  criado_em timestamptz not null default now()
);

create or replace function public.tg_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (usuario_id, entidade, entidade_id, acao, antes, depois)
  values (
    auth.uid(), tg_table_name,
    coalesce((case when tg_op = 'DELETE' then old.id else new.id end)::text, null),
    case tg_op when 'INSERT' then 'criar' when 'UPDATE' then 'editar' else 'remover' end,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create trigger aud_clientes after insert or update or delete on public.clientes
  for each row execute function public.tg_auditoria();
create trigger aud_obrigacoes after insert or update or delete on public.obrigacoes
  for each row execute function public.tg_auditoria();
create trigger aud_departamentos after insert or update or delete on public.departamentos
  for each row execute function public.tg_auditoria();

-- =============================================================
-- CALENDÁRIO: dia útil, vencimento
-- =============================================================
create or replace function public.eh_dia_util(p_data date, p_uf text default null, p_cidade text default null)
returns boolean language sql stable as $$
  select extract(isodow from p_data) < 6
     and not exists (
       select 1 from public.feriados f
       where f.data = p_data
         and (f.abrangencia = 'nacional'
              or (f.abrangencia = 'estadual' and f.uf = p_uf)
              or (f.abrangencia = 'municipal' and f.uf = p_uf and lower(f.cidade) = lower(p_cidade)))
     )
$$;

create or replace function public.dia_permitido(
  p_data date, p_sab boolean, p_dom boolean, p_fer boolean, p_uf text, p_cidade text
) returns boolean language sql stable as $$
  select case extract(isodow from p_data)
           when 6 then p_sab
           when 7 then p_dom
           else true end
     and (p_fer or not exists (
       select 1 from public.feriados f
       where f.data = p_data
         and (f.abrangencia = 'nacional'
              or (f.abrangencia = 'estadual' and f.uf = p_uf)
              or (f.abrangencia = 'municipal' and f.uf = p_uf and lower(f.cidade) = lower(p_cidade)))))
$$;

-- soma (ou subtrai, com n negativo) dias úteis
create or replace function public.somar_dias_uteis(p_data date, p_n int, p_uf text default null, p_cidade text default null)
returns date language plpgsql stable as $$
declare d date := p_data; passo int := sign(p_n); faltam int := abs(p_n);
begin
  while faltam > 0 loop
    d := d + passo;
    if public.eh_dia_util(d, p_uf, p_cidade) then faltam := faltam - 1; end if;
  end loop;
  return d;
end $$;

-- Calcula o vencimento de uma obrigação para uma competência (1º dia do mês)
create or replace function public.calcular_vencimento(
  p_obrigacao public.obrigacoes, p_competencia date, p_uf text default null, p_cidade text default null,
  p_meses_extra int default 0
) returns date language plpgsql stable as $$
declare
  mes date := (date_trunc('month', p_competencia)
               + make_interval(months => p_obrigacao.meses_apos_competencia + p_meses_extra))::date;
  ultimo int := extract(day from (mes + interval '1 month - 1 day'))::int;
  d date;
  passo int := case when p_obrigacao.ajuste_dia_nao_util = 'antecipar' then -1 else 1 end;
  guarda int := 0;
begin
  if p_obrigacao.tipo_dia = 'util' then
    -- N-ésimo dia útil do mês
    d := public.somar_dias_uteis(mes - 1, p_obrigacao.dia_vencimento, p_uf, p_cidade);
  else
    d := mes + (least(p_obrigacao.dia_vencimento, ultimo) - 1);
  end if;

  while not public.dia_permitido(d, p_obrigacao.permite_sabado, p_obrigacao.permite_domingo,
                                 p_obrigacao.permite_feriado, p_uf, p_cidade) loop
    d := d + passo;
    guarda := guarda + 1;
    exit when guarda > 15;
  end loop;
  return d;
end $$;

-- A obrigação vale para a competência?
create or replace function public.obrigacao_na_competencia(p_obrigacao public.obrigacoes, p_competencia date)
returns boolean language sql immutable as $$
  select case
    when p_obrigacao.frequencia = 'E' then false
    when cardinality(p_obrigacao.meses_competencia) > 0
      then extract(month from p_competencia)::int = any(p_obrigacao.meses_competencia)
    when p_obrigacao.frequencia in ('M','D','L') then true
    when p_obrigacao.frequencia = 'B' then extract(month from p_competencia)::int % 2 = 0
    when p_obrigacao.frequencia in ('T','2','3') then extract(month from p_competencia)::int % 3 = 0
    when p_obrigacao.frequencia = '4' then extract(month from p_competencia)::int % 4 = 0
    when p_obrigacao.frequencia = 'S' then extract(month from p_competencia)::int in (6, 12)
    when p_obrigacao.frequencia = 'A' then extract(month from p_competencia)::int = 12
    else false
  end
$$;

-- Liga obrigações aos clientes conforme regime/particularidades (não remove vínculos manuais)
create or replace function public.aplicar_regras_obrigacoes() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;
  insert into public.cliente_obrigacoes (cliente_id, obrigacao_id)
  select c.id, o.id
  from public.clientes c
  cross join public.obrigacoes o
  where c.status = 'ativo' and o.ativa and o.frequencia <> 'E'
    and (cardinality(o.regimes) = 0 or c.regime_tributario = any(o.regimes))
    and (cardinality(o.particularidades_todas) = 0 or o.particularidades_todas <@ array(
          select particularidade_id from public.cliente_particularidades cp where cp.cliente_id = c.id))
    and (cardinality(o.particularidades_alguma) = 0 or o.particularidades_alguma && array(
          select particularidade_id from public.cliente_particularidades cp where cp.cliente_id = c.id))
    and (cardinality(o.regimes) > 0 or cardinality(o.particularidades_todas) > 0
         or cardinality(o.particularidades_alguma) > 0)
  on conflict (cliente_id, obrigacao_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- =============================================================
-- GERAÇÃO DE TAREFAS DA COMPETÊNCIA
-- =============================================================
create or replace function public.gerar_tarefas(p_competencia date)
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
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;

  for r in
    select co.id as co_id, co.responsavel_exclusivo_id, c.id as cliente_id, c.uf, c.cidade,
           c.razao_social, o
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
        resp, auth.uid(),
        (r.o).gera_multa, (r.o).exige_revisao, (r.o).publicar_no_portal)
      on conflict do nothing
      returning id into nova;

      if nova is not null then
        insert into public.tarefa_atividades (tarefa_id, ordem, tipo, titulo, obrigatoria)
        select nova, a.ordem, a.tipo, a.titulo, a.obrigatoria
        from public.obrigacao_atividades a where a.obrigacao_id = (r.o).id;

        insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
        values (nova, 'sistema', 'Tarefa gerada automaticamente para a competência '
                || to_char(comp, 'MM/YYYY'), auth.uid());
        total := total + 1;
        nova := null;
      end if;
    end loop;
  end loop;
  return total;
end $$;

-- =============================================================
-- AÇÕES SOBRE TAREFAS
-- =============================================================
create or replace function public.concluir_tarefa(p_tarefa uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tarefas;
begin
  select * into t from public.tarefas where id = p_tarefa;
  if not found then raise exception 'Tarefa não encontrada'; end if;
  if not (public.ve_todas_tarefas() or t.departamento_id in (select public.meus_departamentos())) then
    raise exception 'Sem permissão';
  end if;
  if exists (select 1 from public.tarefa_atividades where tarefa_id = p_tarefa and obrigatoria and not feita) then
    raise exception 'Há atividades obrigatórias pendentes';
  end if;
  update public.tarefas
     set estado = case when exige_revisao then 'concluida' else 'finalizada' end,
         data_conclusao = now(), concluidor_id = auth.uid(),
         data_finalizacao = case when exige_revisao then null else now() end,
         finalizador_id = case when exige_revisao then null else auth.uid() end
   where id = p_tarefa;
  insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
  values (p_tarefa, 'sistema', 'Tarefa concluída', auth.uid());
end $$;

create or replace function public.finalizar_tarefa(p_tarefa uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.tarefas set estado = 'finalizada', data_finalizacao = now(), finalizador_id = auth.uid()
   where id = p_tarefa and estado = 'concluida'
     and (public.ve_todas_tarefas() or departamento_id in (select public.meus_departamentos()));
  if not found then raise exception 'Tarefa não está concluída ou sem permissão'; end if;
  insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
  values (p_tarefa, 'sistema', 'Revisão aprovada — tarefa finalizada', auth.uid());
end $$;

create or replace function public.dispensar_tarefa(p_tarefa uuid, p_justificativa text) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tarefas;
begin
  select * into t from public.tarefas where id = p_tarefa;
  if not public.tem_permissao_depto(t.departamento_id, 'pode_dispensar_obrigacoes') then
    raise exception 'Sem permissão para dispensar obrigações neste departamento';
  end if;
  if coalesce(trim(p_justificativa), '') = '' then raise exception 'Informe a justificativa'; end if;
  update public.tarefas set estado = 'dispensada', justificativa_dispensa = p_justificativa where id = p_tarefa;
  insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
  values (p_tarefa, 'dispensa', 'Dispensada: ' || p_justificativa, auth.uid());
end $$;

create or replace function public.prorrogar_tarefa(p_tarefa uuid, p_novo_vencimento date, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tarefas;
begin
  select * into t from public.tarefas where id = p_tarefa;
  if not (public.ve_todas_tarefas() or t.departamento_id in (select public.meus_departamentos())) then
    raise exception 'Sem permissão';
  end if;
  update public.tarefas
     set data_vencimento = p_novo_vencimento,
         data_meta = least(coalesce(data_meta, p_novo_vencimento), p_novo_vencimento)
   where id = p_tarefa;
  insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
  values (p_tarefa, 'prorrogacao',
          'Vencimento prorrogado de ' || coalesce(to_char(t.data_vencimento,'DD/MM/YYYY'),'—')
          || ' para ' || to_char(p_novo_vencimento,'DD/MM/YYYY')
          || coalesce(' — ' || nullif(trim(p_motivo), ''), ''), auth.uid());
end $$;

create or replace function public.reabrir_tarefa(p_tarefa uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.tarefas
     set estado = 'aberta', data_conclusao = null, data_finalizacao = null,
         concluidor_id = null, finalizador_id = null, justificativa_dispensa = null
   where id = p_tarefa
     and (public.ve_todas_tarefas() or departamento_id in (select public.meus_departamentos()));
  if not found then raise exception 'Sem permissão'; end if;
  insert into public.tarefa_andamentos (tarefa_id, tipo, texto, usuario_id)
  values (p_tarefa, 'sistema', 'Tarefa reaberta', auth.uid());
end $$;

-- =============================================================
-- ROW LEVEL SECURITY
-- =============================================================
alter table public.cargos enable row level security;
alter table public.usuarios enable row level security;
alter table public.departamentos enable row level security;
alter table public.usuario_departamentos enable row level security;
alter table public.status_complementares enable row level security;
alter table public.particularidades enable row level security;
alter table public.grupos_clientes enable row level security;
alter table public.clientes enable row level security;
alter table public.cliente_contatos enable row level security;
alter table public.cliente_grupos enable row level security;
alter table public.cliente_particularidades enable row level security;
alter table public.cliente_responsaveis enable row level security;
alter table public.obrigacoes enable row level security;
alter table public.obrigacao_atividades enable row level security;
alter table public.cliente_obrigacoes enable row level security;
alter table public.feriados enable row level security;
alter table public.tarefas enable row level security;
alter table public.tarefa_convidados enable row level security;
alter table public.tarefa_atividades enable row level security;
alter table public.tarefa_andamentos enable row level security;
alter table public.anexos enable row level security;
alter table public.auditoria enable row level security;

-- Cadastros: toda a equipe ativa lê; só admin escreve
do $$
declare t text;
begin
  foreach t in array array['cargos','departamentos','usuario_departamentos','status_complementares',
    'particularidades','grupos_clientes','clientes','cliente_contatos','cliente_grupos',
    'cliente_particularidades','cliente_responsaveis','obrigacoes','obrigacao_atividades',
    'cliente_obrigacoes','feriados']
  loop
    execute format('create policy "%1$s_leitura" on public.%1$I for select to authenticated using (public.usuario_ativo())', t);
    execute format('create policy "%1$s_admin" on public.%1$I for all to authenticated using (public.eh_admin()) with check (public.eh_admin())', t);
  end loop;
end $$;

-- Contatos de cliente: equipe também pode editar
create policy cliente_contatos_equipe on public.cliente_contatos for all to authenticated
  using (public.usuario_ativo()) with check (public.usuario_ativo());

-- Usuários: equipe ativa lê todos (e cada um vê a si mesmo); cada um edita o próprio perfil
-- (sem virar admin nem se ativar); admin edita todos
create policy usuarios_leitura on public.usuarios for select to authenticated
  using (public.usuario_ativo() or id = auth.uid());
create policy usuarios_admin on public.usuarios for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
create policy usuarios_proprio on public.usuarios for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid()
              and admin = (select u.admin from public.usuarios u where u.id = auth.uid())
              and ativo = (select u.ativo from public.usuarios u where u.id = auth.uid()));

-- Tarefas: visíveis para quem é do departamento, responsável, convidado ou tem acesso total
create or replace function public.pode_ver_tarefa(p_tarefa public.tarefas) returns boolean
language sql stable security definer set search_path = public as $$
  select public.usuario_ativo() and (
         public.ve_todas_tarefas()
      or p_tarefa.departamento_id in (select public.meus_departamentos())
      or p_tarefa.responsavel_id = auth.uid()
      or p_tarefa.criador_id = auth.uid()
      or exists (select 1 from public.tarefa_convidados c where c.tarefa_id = p_tarefa.id and c.usuario_id = auth.uid()))
$$;

create policy tarefas_leitura on public.tarefas for select to authenticated
  using (public.pode_ver_tarefa(tarefas));
create policy tarefas_insercao on public.tarefas for insert to authenticated
  with check (public.eh_admin() or departamento_id in (select public.meus_departamentos()));
create policy tarefas_edicao on public.tarefas for update to authenticated
  using (public.pode_ver_tarefa(tarefas)) with check (public.pode_ver_tarefa(tarefas));
create policy tarefas_exclusao on public.tarefas for delete to authenticated using (public.eh_admin());

create policy convidados_rw on public.tarefa_convidados for all to authenticated
  using (exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t)))
  with check (exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t)));
create policy atividades_rw on public.tarefa_atividades for all to authenticated
  using (exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t)))
  with check (exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t)));
create policy andamentos_leitura on public.tarefa_andamentos for select to authenticated
  using (exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t)));
create policy andamentos_insercao on public.tarefa_andamentos for insert to authenticated
  with check (usuario_id = auth.uid() and tipo = 'usuario'
              and exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t)));
create policy anexos_rw on public.anexos for all to authenticated
  using (tarefa_id is null or exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t)))
  with check (tarefa_id is null or exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t)));

create policy auditoria_admin on public.auditoria for select to authenticated using (public.eh_admin());

-- Funções chamáveis pelo app
grant execute on function public.gerar_tarefas(date) to authenticated;
grant execute on function public.aplicar_regras_obrigacoes() to authenticated;
grant execute on function public.concluir_tarefa(uuid) to authenticated;
grant execute on function public.finalizar_tarefa(uuid) to authenticated;
grant execute on function public.dispensar_tarefa(uuid, text) to authenticated;
grant execute on function public.prorrogar_tarefa(uuid, date, text) to authenticated;
grant execute on function public.reabrir_tarefa(uuid) to authenticated;

-- ===== migrations/20261113010000_fase2.sql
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

-- ===== migrations/20261113020000_fase3.sql
-- =============================================================
-- Fase 3 — portal do cliente, apontamento de horas, configurações
-- Rode DEPOIS das migrações da fase 1 e 2
-- =============================================================

-- ---------- CONFIGURAÇÕES DO ESCRITÓRIO (linha única) ----------
create table public.configuracoes (
  id int primary key default 1 check (id = 1),
  nome_escritorio text not null default 'Nosso escritório',
  email_contato text,
  whatsapp text,
  url_publica text,          -- ex.: https://rotina.seuescritorio.com.br (links do portal)
  atualizado_em timestamptz not null default now()
);
insert into public.configuracoes (id) values (1) on conflict do nothing;
alter table public.configuracoes enable row level security;
create policy configuracoes_leitura on public.configuracoes for select to authenticated using (public.usuario_ativo());
create policy configuracoes_admin on public.configuracoes for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- ---------- PORTAL: pedidos de documentos por link ----------
create table public.portal_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  tarefa_id uuid references public.tarefas(id) on delete set null,
  titulo text not null,
  instrucoes text,
  itens text[] not null default '{}',     -- lista de documentos pedidos
  expira_em date,
  status text not null default 'aberto' check (status in ('aberto','recebido','encerrado')),
  criado_por uuid references public.usuarios(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  recebido_em timestamptz
);
create index portal_links_cliente_idx on public.portal_links (cliente_id);
alter table public.portal_links enable row level security;
create policy portal_links_equipe on public.portal_links for all to authenticated
  using (public.usuario_ativo()) with check (public.usuario_ativo());

alter table public.anexos
  add column if not exists portal_link_id uuid references public.portal_links(id) on delete set null;

-- Link válido (aberto/recebido e não vencido) → retorna a linha
create or replace function public._portal_link(p_token text) returns public.portal_links
language sql stable security definer set search_path = public as $$
  select * from public.portal_links
  where token = p_token
    and status <> 'encerrado'
    and (expira_em is null or expira_em >= (now() at time zone 'America/Sao_Paulo')::date)
$$;
revoke all on function public._portal_link(text) from public, anon, authenticated;

-- Dados que o cliente vê na página do portal
create or replace function public.portal_abrir(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l public.portal_links;
begin
  l := public._portal_link(p_token);
  if l.id is null then return null; end if;
  return jsonb_build_object(
    'escritorio', (select jsonb_build_object('nome', nome_escritorio, 'email', email_contato, 'whatsapp', whatsapp)
                   from public.configuracoes where id = 1),
    'cliente', (select jsonb_build_object('nome', coalesce(apelido, razao_social)) from public.clientes where id = l.cliente_id),
    'pedido', jsonb_build_object('titulo', l.titulo, 'instrucoes', l.instrucoes, 'itens', to_jsonb(l.itens),
                                 'expira_em', l.expira_em, 'status', l.status),
    'enviados', coalesce((select jsonb_agg(jsonb_build_object('nome', a.nome, 'criado_em', a.criado_em) order by a.criado_em desc)
                          from public.anexos a where a.portal_link_id = l.id), '[]'::jsonb),
    'publicadas', coalesce((
      select jsonb_agg(x order by x->>'vencimento' desc) from (
        select jsonb_build_object(
          'assunto', t.assunto, 'competencia', t.competencia, 'vencimento', t.data_vencimento, 'estado', t.estado,
          'anexos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome))
                              from public.anexos a where a.tarefa_id = t.id and not a.enviado_pelo_cliente), '[]'::jsonb)
        ) as x
        from public.tarefas t
        where t.cliente_id = l.cliente_id and t.publicada_no_portal
          and t.data_vencimento >= (current_date - interval '120 days')
        order by t.data_vencimento desc
        limit 50
      ) s), '[]'::jsonb)
  );
end $$;

-- Registra um arquivo que o cliente enviou ao Storage (caminho portal/<token>/...)
create or replace function public.portal_registrar_arquivo(
  p_token text, p_nome text, p_caminho text, p_tamanho bigint, p_mime text
) returns void
language plpgsql security definer set search_path = public as $$
declare l public.portal_links;
begin
  l := public._portal_link(p_token);
  if l.id is null then raise exception 'Link inválido ou expirado'; end if;
  if p_caminho not like 'portal/' || p_token || '/%' then raise exception 'Caminho inválido'; end if;

  insert into public.anexos (tarefa_id, cliente_id, nome, storage_path, tamanho, mime, enviado_pelo_cliente, portal_link_id)
  values (l.tarefa_id, l.cliente_id, left(p_nome, 255), p_caminho, p_tamanho, p_mime, true, l.id);

  update public.portal_links set status = 'recebido', recebido_em = now() where id = l.id;

  if l.tarefa_id is not null then
    insert into public.tarefa_andamentos (tarefa_id, tipo, texto)
    values (l.tarefa_id, 'cliente', 'Cliente enviou pelo portal: ' || left(p_nome, 255));
    update public.tarefas set pendencia = null where id = l.tarefa_id and pendencia is not null;
  end if;
end $$;

-- Caminho de um anexo publicado (para gerar link de download ao cliente)
create or replace function public.portal_caminho_anexo(p_token text, p_anexo uuid) returns text
language sql stable security definer set search_path = public as $$
  select a.storage_path
  from public.anexos a
  join public.tarefas t on t.id = a.tarefa_id
  where a.id = p_anexo and t.publicada_no_portal
    and t.cliente_id = (public._portal_link(p_token)).cliente_id
$$;

create or replace function public.anexo_publicado(p_nome text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.anexos a join public.tarefas t on t.id = a.tarefa_id
    where a.storage_path = p_nome and t.publicada_no_portal)
$$;

create or replace function public.portal_token_valido(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select (public._portal_link(p_token)).id is not null
$$;

grant execute on function public.portal_abrir(text) to anon, authenticated;
grant execute on function public.portal_registrar_arquivo(text, text, text, bigint, text) to anon, authenticated;
grant execute on function public.portal_caminho_anexo(text, uuid) to anon, authenticated;
grant execute on function public.anexo_publicado(text) to anon, authenticated;
grant execute on function public.portal_token_valido(text) to anon, authenticated;

-- Storage: o cliente (anônimo) só envia para portal/<token válido>/...
create policy portal_envio_cliente on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'anexos'
              and (string_to_array(name, '/'))[1] = 'portal'
              and public.portal_token_valido((string_to_array(name, '/'))[2]));
-- e só baixa arquivos de tarefas publicadas (o link é gerado após conferir o token)
create policy portal_leitura_publicados on storage.objects for select to anon
  using (bucket_id = 'anexos' and public.anexo_publicado(name));
-- a equipe vê os arquivos que os clientes enviaram
create policy portal_leitura_equipe on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and (string_to_array(name, '/'))[1] = 'portal' and public.usuario_ativo());
create policy portal_remocao_equipe on storage.objects for delete to authenticated
  using (bucket_id = 'anexos' and (string_to_array(name, '/'))[1] = 'portal' and public.usuario_ativo());

-- Anexos sem tarefa (enviados ao cliente) ficam visíveis para a equipe ativa
drop policy if exists anexos_rw on public.anexos;
create policy anexos_rw on public.anexos for all to authenticated
  using (public.usuario_ativo() and (tarefa_id is null or exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t))))
  with check (public.usuario_ativo() and (tarefa_id is null or exists (select 1 from public.tarefas t where t.id = tarefa_id and public.pode_ver_tarefa(t))));

-- ---------- APONTAMENTO DE HORAS ----------
create table public.categorias_tempo (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique
);
insert into public.categorias_tempo (nome) values
  ('Execução'), ('Revisão'), ('Atendimento ao cliente'), ('Retrabalho'), ('Interno')
on conflict do nothing;
alter table public.categorias_tempo enable row level security;
create policy categorias_tempo_leitura on public.categorias_tempo for select to authenticated using (public.usuario_ativo());
create policy categorias_tempo_admin on public.categorias_tempo for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create table public.apontamentos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios(id) on delete cascade,
  tarefa_id uuid references public.tarefas(id) on delete set null,
  cliente_id uuid references public.clientes(id) on delete set null,
  categoria_id uuid references public.categorias_tempo(id) on delete set null,
  data date not null default current_date,
  minutos int not null check (minutos > 0 and minutos <= 24 * 60),
  descricao text,
  criado_em timestamptz not null default now()
);
create index apontamentos_usuario_data_idx on public.apontamentos (usuario_id, data);
create index apontamentos_tarefa_idx on public.apontamentos (tarefa_id);
alter table public.apontamentos enable row level security;
create policy apontamentos_leitura on public.apontamentos for select to authenticated
  using (usuario_id = auth.uid() or public.ve_todas_tarefas());
create policy apontamentos_proprio on public.apontamentos for insert to authenticated
  with check (usuario_id = auth.uid() and public.usuario_ativo());
create policy apontamentos_remocao on public.apontamentos for delete to authenticated
  using (usuario_id = auth.uid() or public.eh_admin());

-- Cliente do apontamento vem da tarefa, se houver
create or replace function public.tg_apontamento_cliente() returns trigger
language plpgsql as $$
begin
  if new.tarefa_id is not null and new.cliente_id is null then
    select cliente_id into new.cliente_id from public.tarefas where id = new.tarefa_id;
  end if;
  return new;
end $$;
create trigger apontamento_cliente before insert on public.apontamentos
  for each row execute function public.tg_apontamento_cliente();

-- Horas no período, por pessoa e por cliente (RLS de quem consulta)
create or replace function public.relatorio_horas(p_inicio date, p_fim date)
returns table (usuario_id uuid, nome text, minutos bigint, apontamentos bigint)
language sql stable security invoker set search_path = public as $$
  select u.id, u.nome, sum(a.minutos), count(*)
  from public.apontamentos a join public.usuarios u on u.id = a.usuario_id
  where a.data between p_inicio and p_fim
  group by u.id, u.nome
  order by 3 desc
$$;

create or replace function public.relatorio_horas_clientes(p_inicio date, p_fim date)
returns table (cliente_id uuid, nome text, honorario numeric, minutos bigint)
language sql stable security invoker set search_path = public as $$
  select c.id, coalesce(c.apelido, c.razao_social), c.honorario, sum(a.minutos)
  from public.apontamentos a join public.clientes c on c.id = a.cliente_id
  where a.data between p_inicio and p_fim
  group by c.id, c.apelido, c.razao_social, c.honorario
  order by 4 desc
  limit 30
$$;

grant execute on function public.relatorio_horas(date, date) to authenticated;
grant execute on function public.relatorio_horas_clientes(date, date) to authenticated;

-- ===== migrations/20261113030000_fase4_perfis_departamentos.sql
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

-- ===== seed.sql
-- Dados iniciais. Rode depois da migração (SQL Editor do Supabase ou `supabase db reset`).
-- ATENÇÃO: as regras de vencimento das obrigações abaixo são um PONTO DE PARTIDA e devem
-- ser conferidas pela equipe contábil antes do uso. Ajuste pela tela de Obrigações.

insert into public.departamentos (nome) values
  ('Fiscal'), ('Contábil'), ('Pessoal (Folha)'), ('Societário'), ('Financeiro')
on conflict do nothing;

insert into public.particularidades (nome, descricao) values
  ('Tem funcionários', 'Possui folha de pagamento com empregados'),
  ('Só pró-labore', 'Folha apenas com sócios'),
  ('Prestador de serviço', 'Recolhe ISS'),
  ('Comércio/Indústria', 'Contribuinte de ICMS'),
  ('Retenções na fonte', 'Sofre ou faz retenções (EFD-Reinf)')
on conflict do nothing;

-- Feriados nacionais e datas sem expediente bancário
insert into public.feriados (data, nome, abrangencia) values
  ('2026-01-01','Confraternização Universal','nacional'),
  ('2026-02-16','Carnaval','nacional'),
  ('2026-02-17','Carnaval','nacional'),
  ('2026-04-03','Sexta-feira Santa','nacional'),
  ('2026-04-21','Tiradentes','nacional'),
  ('2026-05-01','Dia do Trabalho','nacional'),
  ('2026-06-04','Corpus Christi','nacional'),
  ('2026-09-07','Independência','nacional'),
  ('2026-10-12','Nossa Senhora Aparecida','nacional'),
  ('2026-11-02','Finados','nacional'),
  ('2026-11-15','Proclamação da República','nacional'),
  ('2026-11-20','Consciência Negra','nacional'),
  ('2026-12-25','Natal','nacional'),
  ('2027-01-01','Confraternização Universal','nacional'),
  ('2027-02-08','Carnaval','nacional'),
  ('2027-02-09','Carnaval','nacional'),
  ('2027-03-26','Sexta-feira Santa','nacional'),
  ('2027-04-21','Tiradentes','nacional'),
  ('2027-05-01','Dia do Trabalho','nacional'),
  ('2027-05-27','Corpus Christi','nacional'),
  ('2027-09-07','Independência','nacional'),
  ('2027-10-12','Nossa Senhora Aparecida','nacional'),
  ('2027-11-02','Finados','nacional'),
  ('2027-11-15','Proclamação da República','nacional'),
  ('2027-11-20','Consciência Negra','nacional'),
  ('2027-12-25','Natal','nacional')
on conflict do nothing;

-- Obrigações de exemplo (CONFERIR)
insert into public.obrigacoes
  (nome, sigla, departamento_id, frequencia, dia_vencimento, tipo_dia, meses_apos_competencia,
   ajuste_dia_nao_util, dias_meta_antes, dias_acao_antes, regimes, gera_multa, descricao)
select v.nome, v.sigla, d.id, v.freq, v.dia, v.tipo_dia, v.meses, v.ajuste, v.meta, v.acao, v.regimes, true,
       'Regra inicial — conferir com a legislação vigente.'
from (values
  ('DAS — Simples Nacional', 'DAS', 'Fiscal', 'M', 20, 'corrido', 1, 'postergar', 3, 10, array['SIMPLES']),
  ('DAS-MEI', 'DAS-MEI', 'Fiscal', 'M', 20, 'corrido', 1, 'postergar', 3, 10, array['MEI']),
  ('Folha de pagamento', 'FOLHA', 'Pessoal (Folha)', 'M', 5, 'util', 1, 'antecipar', 2, 10, array[]::text[]),
  ('FGTS Digital', 'FGTS', 'Pessoal (Folha)', 'M', 20, 'corrido', 1, 'antecipar', 3, 10, array[]::text[]),
  ('DCTFWeb', 'DCTFWEB', 'Pessoal (Folha)', 'M', 15, 'corrido', 1, 'antecipar', 3, 10, array[]::text[]),
  ('EFD-Reinf', 'REINF', 'Fiscal', 'M', 15, 'corrido', 1, 'antecipar', 3, 10, array['PRESUMIDO','REAL']),
  ('PIS/COFINS', 'PISCOFINS', 'Fiscal', 'M', 25, 'corrido', 1, 'antecipar', 3, 10, array['PRESUMIDO','REAL']),
  ('Balancete mensal', 'BALANCETE', 'Contábil', 'M', 20, 'corrido', 1, 'antecipar', 3, 15, array['PRESUMIDO','REAL'])
) as v(nome, sigla, depto, freq, dia, tipo_dia, meses, ajuste, meta, acao, regimes)
join public.departamentos d on d.nome = v.depto
on conflict do nothing;

-- Checklist padrão
insert into public.obrigacao_atividades (obrigacao_id, ordem, tipo, titulo)
select o.id, a.ordem, a.tipo, a.titulo
from public.obrigacoes o
cross join (values
  (1, 'C', 'Conferir documentos recebidos do cliente'),
  (2, 'B', 'Informar valor apurado'),
  (3, 'D', 'Anexar guia de pagamento'),
  (4, 'E', 'Enviar guia ao cliente')
) as a(ordem, tipo, titulo)
where o.sigla in ('DAS','DAS-MEI','FGTS','DCTFWEB','PISCOFINS')
  and not exists (select 1 from public.obrigacao_atividades x where x.obrigacao_id = o.id);

-- ===== migrations/20261113040000_fase5_importacao_tarefas.sql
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

-- ===== migrations/20261116000000_fase6_desempenho.sql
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

-- ===== migrations/20261116010000_painel_empresas.sql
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

-- ===== migrations/20261116020000_fechamento.sql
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

-- ===== migrations/20261116030000_dezembro_e_fiscal.sql
-- =============================================================
-- 16/11/2026 — pedido do escritório:
-- 1) tirar as tarefas EM ABERTO com vencimento em dezembro/2026 (vieram do G-Click),
--    guardando cópia para poder desfazer;
-- 2) Fiscal: "Notas recebidas" e "Giss Online" obrigatórias para todas as empresas do Fiscal.
-- =============================================================

-- 1) Cópia de segurança (sem acesso pela API: RLS ligada e sem políticas)
create table if not exists public._backup_tarefas_dez2026 as
  select * from public.tarefas where false;
create table if not exists public._backup_atividades_dez2026 as
  select * from public.tarefa_atividades where false;
create table if not exists public._backup_andamentos_dez2026 as
  select * from public.tarefa_andamentos where false;
alter table public._backup_tarefas_dez2026 enable row level security;
alter table public._backup_atividades_dez2026 enable row level security;
alter table public._backup_andamentos_dez2026 enable row level security;

create temporary table _alvo as
  select id from public.tarefas
  where estado = 'aberta' and data_vencimento between '2026-12-01' and '2026-12-31';

insert into public._backup_tarefas_dez2026 select t.* from public.tarefas t join _alvo a on a.id = t.id;
insert into public._backup_atividades_dez2026 select x.* from public.tarefa_atividades x join _alvo a on a.id = x.tarefa_id;
insert into public._backup_andamentos_dez2026 select x.* from public.tarefa_andamentos x join _alvo a on a.id = x.tarefa_id;
delete from public.tarefas t using _alvo a where t.id = a.id;

-- Para desfazer:
--   insert into public.tarefas select * from public._backup_tarefas_dez2026 on conflict do nothing;
--   (e o mesmo para tarefa_atividades / tarefa_andamentos)

-- 2) "Notas recebidas" no Fiscal (prazo inicial; ajuste em Obrigações)
insert into public.obrigacoes (nome, sigla, departamento_id, frequencia, dia_vencimento, tipo_dia,
  meses_apos_competencia, ajuste_dia_nao_util, dias_meta_antes, dias_acao_antes, gera_multa, descricao)
select 'Notas recebidas', 'NOTAS', d.id, 'M', 5, 'corrido', 1, 'postergar', 0, 5, false,
       'Recebimento/conferência das notas do mês. Obrigatória para todas as empresas do Fiscal. Prazo inicial: dia 5 do mês seguinte — ajuste se precisar.'
from public.departamentos d where d.nome = 'Fiscal'
on conflict (nome, departamento_id) do nothing;

-- Empresas do Fiscal = clientes ativos com alguma obrigação do Fiscal vinculada
insert into public.cliente_obrigacoes (cliente_id, obrigacao_id, ativa, observacao)
select distinct co.cliente_id, o2.id, true, 'Obrigatória no Fiscal'
from public.cliente_obrigacoes co
join public.obrigacoes o on o.id = co.obrigacao_id
join public.departamentos d on d.id = o.departamento_id and d.nome = 'Fiscal'
join public.clientes c on c.id = co.cliente_id and c.status = 'ativo'
join public.obrigacoes o2 on o2.departamento_id = d.id and o2.nome in ('Notas recebidas', 'Giss Online')
where co.ativa
on conflict (cliente_id, obrigacao_id) do update set ativa = true;

-- Gera as duas na competência em fechamento (10/2026), sem duplicar as que já existem
do $$
declare r record; venc date; comp date := '2026-10-01';
begin
  for r in
    select co.cliente_id, co.responsavel_exclusivo_id, c.uf, c.cidade, o
    from public.cliente_obrigacoes co
    join public.clientes c on c.id = co.cliente_id and c.status = 'ativo'
    join public.obrigacoes o on o.id = co.obrigacao_id
    join public.departamentos d on d.id = o.departamento_id and d.nome = 'Fiscal'
    where co.ativa and o.nome in ('Notas recebidas', 'Giss Online')
  loop
    venc := public.calcular_vencimento(r.o, comp, r.uf, r.cidade, 0);
    insert into public.tarefas (tipo, obrigacao_id, cliente_id, departamento_id, assunto, competencia,
      data_vencimento, data_meta, data_acao, responsavel_id, gera_multa)
    values ('obrigacao', (r.o).id, r.cliente_id, (r.o).departamento_id, (r.o).nome, comp,
      venc, public.somar_dias_uteis(venc, -(r.o).dias_meta_antes, r.uf, r.cidade), venc - (r.o).dias_acao_antes,
      coalesce(r.responsavel_exclusivo_id, (select usuario_id from public.cliente_responsaveis
                where cliente_id = r.cliente_id and departamento_id = (r.o).departamento_id)),
      (r.o).gera_multa)
    on conflict do nothing;
  end loop;
end $$;

select (select count(*) from public._backup_tarefas_dez2026) as copiadas_e_apagadas,
       (select count(*) from public.tarefas where estado = 'aberta' and data_vencimento between '2026-12-01' and '2026-12-31') as abertas_dez_restantes,
       (select count(*) from public.cliente_obrigacoes co join public.obrigacoes o on o.id = co.obrigacao_id where o.nome = 'Notas recebidas') as vinculos_notas,
       (select count(*) from public.cliente_obrigacoes co join public.obrigacoes o on o.id = co.obrigacao_id where o.nome = 'Giss Online') as vinculos_giss,
       (select count(*) from public.tarefas t join public.obrigacoes o on o.id = t.obrigacao_id where o.nome = 'Notas recebidas' and t.competencia = '2026-10-01') as tarefas_notas_10,
       (select count(*) from public.tarefas t join public.obrigacoes o on o.id = t.obrigacao_id where o.nome = 'Giss Online' and t.competencia = '2026-10-01') as tarefas_giss_10;

-- ===== migrations/20261116040000_somente_novembro.sql
-- =============================================================
-- 16/11/2026 — pedido do escritório: manter só as tarefas com vencimento em
-- novembro/2026. Todas as outras (abertas e histórico) foram apagadas,
-- com cópia completa nas tabelas _backup_*_fora_nov.
--
-- Para desfazer:
--   insert into public.tarefas select * from public._backup_tarefas_fora_nov on conflict do nothing;
--   insert into public.tarefa_atividades select * from public._backup_atividades_fora_nov on conflict do nothing;
--   insert into public.tarefa_andamentos select * from public._backup_andamentos_fora_nov on conflict do nothing;
--   insert into public.anexos select * from public._backup_anexos_fora_nov on conflict do nothing;
-- =============================================================
-- begin; (removido: o arquivo inteiro roda numa transação só)

create table if not exists public._backup_tarefas_fora_nov as select * from public.tarefas where false;
create table if not exists public._backup_atividades_fora_nov as select * from public.tarefa_atividades where false;
create table if not exists public._backup_andamentos_fora_nov as select * from public.tarefa_andamentos where false;
create table if not exists public._backup_anexos_fora_nov as select * from public.anexos where false;
alter table public._backup_tarefas_fora_nov enable row level security;
alter table public._backup_atividades_fora_nov enable row level security;
alter table public._backup_andamentos_fora_nov enable row level security;
alter table public._backup_anexos_fora_nov enable row level security;

create temporary table _fora as
  select id from public.tarefas
  where data_vencimento is null or data_vencimento not between '2026-11-01' and '2026-11-30';

insert into public._backup_tarefas_fora_nov select t.* from public.tarefas t join _fora f on f.id = t.id;
insert into public._backup_atividades_fora_nov select x.* from public.tarefa_atividades x join _fora f on f.id = x.tarefa_id;
insert into public._backup_andamentos_fora_nov select x.* from public.tarefa_andamentos x join _fora f on f.id = x.tarefa_id;
insert into public._backup_anexos_fora_nov select x.* from public.anexos x join _fora f on f.id = x.tarefa_id;

-- tarefas vinculadas a uma tarefa apagada perdem só o vínculo
update public.tarefas set tarefa_vinculada_id = null where tarefa_vinculada_id in (select id from _fora);
delete from public.tarefas t using _fora f where t.id = f.id;

-- commit; (removido: o arquivo inteiro roda numa transação só)

select (select count(*) from public._backup_tarefas_fora_nov) as copiadas_e_apagadas,
       (select count(*) from public._backup_anexos_fora_nov) as anexos_copiados,
       (select count(*) from public.tarefas) as tarefas_restantes,
       (select count(*) from public.tarefas where data_vencimento not between '2026-11-01' and '2026-11-30') as fora_de_novembro,
       (select min(data_vencimento) || ' a ' || max(data_vencimento) from public.tarefas) as faixa_vencimento;

-- ===== migrations/20261116050000_organizacao.sql
-- =============================================================
-- Organização: carteiras, conferência de obrigações, checklists padrão,
-- preferências de aviso
-- =============================================================

-- ---------- CARTEIRAS ----------
-- Define o responsável de um departamento para várias empresas e passa para ele
-- as tarefas em aberto (e em revisão) dessas empresas naquele departamento.
create or replace function public.atribuir_carteira(p_clientes uuid[], p_departamento uuid, p_usuario uuid)
returns table (empresas int, tarefas int)
language plpgsql security invoker set search_path = public as $$
declare n_emp int; n_tar int;
begin
  if not (select public.eh_admin()) then raise exception 'Apenas administradores'; end if;
  if p_usuario is null then
    delete from public.cliente_responsaveis
     where cliente_id = any (p_clientes) and departamento_id = p_departamento;
    get diagnostics n_emp = row_count;
    update public.tarefas set responsavel_id = null
     where cliente_id = any (p_clientes) and departamento_id = p_departamento and estado in ('aberta','concluida');
    get diagnostics n_tar = row_count;
  else
    insert into public.cliente_responsaveis (cliente_id, departamento_id, usuario_id)
    select unnest(p_clientes), p_departamento, p_usuario
    on conflict (cliente_id, departamento_id) do update set usuario_id = excluded.usuario_id;
    get diagnostics n_emp = row_count;
    -- respeita responsável exclusivo definido na obrigação do cliente
    update public.tarefas t set responsavel_id = p_usuario
     where t.cliente_id = any (p_clientes) and t.departamento_id = p_departamento and t.estado in ('aberta','concluida')
       and not exists (select 1 from public.cliente_obrigacoes co
                       where co.cliente_id = t.cliente_id and co.obrigacao_id = t.obrigacao_id
                         and co.responsavel_exclusivo_id is not null);
    get diagnostics n_tar = row_count;
  end if;
  return query select n_emp, n_tar;
end $$;
grant execute on function public.atribuir_carteira(uuid[], uuid, uuid) to authenticated;

-- ---------- CONFERÊNCIA DAS OBRIGAÇÕES ----------
alter table public.obrigacoes add column if not exists conferida_em timestamptz;
alter table public.obrigacoes add column if not exists conferida_por uuid references public.usuarios(id) on delete set null;

-- Próximo vencimento de exemplo (para a tela de conferência)
create or replace function public.proximo_vencimento(p_obrigacao uuid, p_competencia date default null)
returns date language sql stable security invoker set search_path = public as $$
  select public.calcular_vencimento(o, coalesce(p_competencia,
           (date_trunc('month', current_date) - interval '1 month')::date), null, null, 0)
  from public.obrigacoes o where o.id = p_obrigacao
$$;
grant execute on function public.proximo_vencimento(uuid, date) to authenticated;

-- ---------- PREFERÊNCIA DE AVISO ----------
alter table public.usuarios add column if not exists receber_resumo boolean not null default true;

-- ---------- CHECKLISTS PADRÃO ----------
-- Só cria para obrigações que ainda não têm checklist. Valem para as próximas tarefas geradas;
-- as tarefas que já existem não mudam (para não travar a conclusão do que já está em andamento).
create temporary table _modelo (grupo text, ordem int, tipo char(1), titulo text, obrigatoria boolean);
insert into _modelo values
  ('guia', 1, 'C', 'Conferir documentos e notas do período', true),
  ('guia', 2, 'F', 'Informar valor apurado', true),
  ('guia', 3, 'D', 'Anexar guia de pagamento', true),
  ('guia', 4, 'E', 'Enviar guia ao cliente', true),
  ('declaracao', 1, 'C', 'Conferir informações do período', true),
  ('declaracao', 2, 'C', 'Transmitir a declaração', true),
  ('declaracao', 3, 'A', 'Anexar recibo de entrega', true),
  ('folha', 1, 'C', 'Receber eventos do mês (faltas, horas extras, admissões)', true),
  ('folha', 2, 'C', 'Processar e conferir a folha', true),
  ('folha', 3, 'A', 'Anexar holerites/relatórios', true),
  ('folha', 4, 'E', 'Enviar ao cliente', true),
  ('notas', 1, 'C', 'Receber notas de entrada e saída', true),
  ('notas', 2, 'C', 'Conferir e importar no sistema', true),
  ('contabil', 1, 'C', 'Lançamentos e conciliações', true),
  ('contabil', 2, 'C', 'Conferência dos saldos', true),
  ('contabil', 3, 'A', 'Anexar balancete', false);

create temporary table _grupo as
select o.id,
  case
    when o.nome ~* '^(Notas recebidas|Importar NF)' then 'notas'
    when o.nome ~* '(DAS|IRRF|ISS|ICMS|DIFAL|COFINS|PIS|IPI|CSLL|IRPJ|DARF|FGTS|Parcelamento|PGFN|PPI|CRF)' then 'guia'
    when o.nome ~* '(EFD|SPED|DCTF|DEFIS|DIMOB|DMED|DeSTDA|MIT|Giss|DASN|Reinf|E-?Social|Informe de Rendimentos)' then 'declaracao'
    when o.nome ~* '^(Folha|Adiantamento|13º|Benefício)' then 'folha'
    when o.nome ~* '^(Fechamento|Balancete)' then 'contabil'
  end as grupo
from public.obrigacoes o
where o.ativa and not exists (select 1 from public.obrigacao_atividades a where a.obrigacao_id = o.id);

insert into public.obrigacao_atividades (obrigacao_id, ordem, tipo, titulo, obrigatoria)
select g.id, m.ordem, m.tipo, m.titulo, m.obrigatoria
from _grupo g join _modelo m on m.grupo = g.grupo;

-- ===== migrations/20261116060000_carteiras.sql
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

-- ===== migrations/20261116070000_resumo_diario.sql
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

-- ===== migrations/20261116080000_gestao_equipe.sql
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

-- ===== migrations/20261116090000_corrige_recursao_usuarios.sql
-- Corrige "infinite recursion detected in policy for relation usuarios".
-- A policy usuarios_proprio consultava a própria tabela usuarios no WITH CHECK,
-- o que dispara as policies de novo. Agora usa funções security definer.

create or replace function public.meu_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select admin from public.usuarios where id = auth.uid()), false)
$$;

drop policy if exists usuarios_proprio on public.usuarios;
create policy usuarios_proprio on public.usuarios for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and admin = (select public.meu_admin())
    and ativo = (select public.usuario_ativo())
  );

-- ===== migrations/20261116100000_gestao_tarefas.sql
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

-- ===== migrations/20261116110000_acessos_checklist_perfil.sql
-- =============================================================
-- 1) CHECKLIST: as tarefas em aberto recebem o checklist da obrigação
--    e passam a acompanhar automaticamente as mudanças no checklist.
-- =============================================================

-- Preenche o que falta agora (tarefas importadas do G-Click vieram sem checklist).
insert into public.tarefa_atividades (tarefa_id, ordem, tipo, titulo, obrigatoria)
select t.id, a.ordem, a.tipo, a.titulo, a.obrigatoria
from public.tarefas t
join public.obrigacao_atividades a on a.obrigacao_id = t.obrigacao_id
where t.estado = 'aberta'
  and not exists (select 1 from public.tarefa_atividades x where x.tarefa_id = t.id and lower(x.titulo) = lower(a.titulo));

create or replace function public.tg_sincronizar_checklist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.tarefa_atividades (tarefa_id, ordem, tipo, titulo, obrigatoria)
    select t.id, new.ordem, new.tipo, new.titulo, new.obrigatoria
    from public.tarefas t
    where t.obrigacao_id = new.obrigacao_id and t.estado = 'aberta'
      and not exists (select 1 from public.tarefa_atividades x where x.tarefa_id = t.id and lower(x.titulo) = lower(new.titulo));
    return new;
  elsif tg_op = 'UPDATE' then
    update public.tarefa_atividades ta
       set ordem = new.ordem, tipo = new.tipo, titulo = new.titulo, obrigatoria = new.obrigatoria
      from public.tarefas t
     where t.id = ta.tarefa_id and t.obrigacao_id = old.obrigacao_id and t.estado = 'aberta'
       and lower(ta.titulo) = lower(old.titulo);
    return new;
  else
    -- itens já marcados como feitos ficam (histórico)
    delete from public.tarefa_atividades ta
     using public.tarefas t
     where t.id = ta.tarefa_id and t.obrigacao_id = old.obrigacao_id and t.estado = 'aberta'
       and not ta.feita and lower(ta.titulo) = lower(old.titulo);
    return old;
  end if;
end $$;

drop trigger if exists obrigacao_atividades_sync on public.obrigacao_atividades;
create trigger obrigacao_atividades_sync
  after insert or update or delete on public.obrigacao_atividades
  for each row execute function public.tg_sincronizar_checklist();

-- =============================================================
-- 2) APAGAR OBRIGAÇÃO (some do mapa: as tarefas dela também são apagadas)
-- =============================================================
create or replace function public.excluir_obrigacao(p_obrigacao uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;
  delete from public.tarefas where obrigacao_id = p_obrigacao;
  get diagnostics n = row_count;
  delete from public.obrigacoes where id = p_obrigacao;
  return n;
end $$;
grant execute on function public.excluir_obrigacao(uuid) to authenticated;

-- =============================================================
-- 3) ACESSOS: o administrador define e-mail e senha; a pessoa troca a senha no 1º acesso
-- =============================================================
alter table public.usuarios add column if not exists trocar_senha boolean not null default false;

create or replace function public.admin_criar_usuario(
  p_email text, p_nome text, p_senha text, p_departamentos uuid[] default '{}', p_admin boolean default false
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  novo uuid := gen_random_uuid();
  em text := lower(trim(p_email));
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;
  if em is null or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido'; end if;
  if length(coalesce(p_senha, '')) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres'; end if;
  if exists (select 1 from auth.users where lower(email) = em) then raise exception 'Já existe uma conta com este e-mail'; end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values (
    '00000000-0000-0000-0000-000000000000', novo, 'authenticated', 'authenticated', em,
    extensions.crypt(p_senha, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nome', p_nome), now(), now(),
    '', '', '', '', '', '', '', '');

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (novo::text, novo, jsonb_build_object('sub', novo::text, 'email', em, 'email_verified', true, 'phone_verified', false),
          'email', now(), now(), now());

  -- o gatilho on_auth_user_created já criou o perfil (inativo); libera e marca a troca de senha
  update public.usuarios set nome = coalesce(nullif(trim(p_nome), ''), nome), ativo = true, admin = p_admin, trocar_senha = true
   where id = novo;
  insert into public.usuario_departamentos (usuario_id, departamento_id)
  select novo, d from unnest(coalesce(p_departamentos, '{}')) d
  on conflict do nothing;
  return novo;
end $$;
grant execute on function public.admin_criar_usuario(text, text, text, uuid[], boolean) to authenticated;

-- Troca e-mail e/ou senha de alguém (e confirma o e-mail). Nova senha => troca obrigatória no próximo acesso.
create or replace function public.admin_definir_acesso(p_usuario uuid, p_email text default null, p_senha text default null)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare em text := lower(trim(p_email));
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;
  if em = '' then em := null; end if;
  if p_senha = '' then p_senha := null; end if;
  if em is not null and em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido'; end if;
  if em is not null and exists (select 1 from auth.users where lower(email) = em and id <> p_usuario) then
    raise exception 'Este e-mail já é usado por outra conta';
  end if;
  if p_senha is not null and length(p_senha) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres'; end if;

  update auth.users
     set email = coalesce(em, email),
         encrypted_password = coalesce(extensions.crypt(p_senha, extensions.gen_salt('bf')), encrypted_password),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         confirmation_token = '', email_change = '', email_change_token_new = '', email_change_token_current = '',
         updated_at = now()
   where id = p_usuario;
  if not found then raise exception 'Conta não encontrada'; end if;

  if em is not null then
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', em, 'email_verified', true)
     where user_id = p_usuario and provider = 'email';
    update public.usuarios set email = em where id = p_usuario;
  end if;
  if p_senha is not null then
    update public.usuarios set trocar_senha = true where id = p_usuario;
  end if;
end $$;
grant execute on function public.admin_definir_acesso(uuid, text, text) to authenticated;

-- A própria pessoa avisa que já trocou a senha (chamado depois do updateUser).
create or replace function public.concluir_troca_senha() returns void
language sql security definer set search_path = public as $$
  update public.usuarios set trocar_senha = false where id = auth.uid()
$$;
grant execute on function public.concluir_troca_senha() to authenticated;

-- Contas criadas pelo "Criar conta" que ficaram sem confirmar o e-mail: confirma as já liberadas
-- e as que estão aguardando (o administrador decide liberar ou não na tela Equipe).
update auth.users set email_confirmed_at = now(), confirmation_token = ''
 where email_confirmed_at is null and id in (select id from public.usuarios);

-- =============================================================
-- 4) PERFIL DE EMPRESA EM LOTE + REGRAS
-- =============================================================

-- A empresa atende aos critérios (regime/particularidades) da obrigação?
create or replace function public.cliente_atende_obrigacao(p_obrigacao public.obrigacoes, p_cliente uuid, p_regime text)
returns boolean language sql stable security definer set search_path = public as $$
  select (cardinality(p_obrigacao.regimes) = 0 or p_regime = any(p_obrigacao.regimes))
     and (cardinality(p_obrigacao.particularidades_todas) = 0 or p_obrigacao.particularidades_todas <@ array(
           select particularidade_id from public.cliente_particularidades where cliente_id = p_cliente))
     and (cardinality(p_obrigacao.particularidades_alguma) = 0 or p_obrigacao.particularidades_alguma && array(
           select particularidade_id from public.cliente_particularidades where cliente_id = p_cliente))
$$;

-- Ajusta os vínculos das empresas às obrigações que têm regra (regime/particularidades):
-- vincula as que passaram a valer e pausa as que deixaram de valer. Obrigações sem regra não mudam.
create or replace function public.sincronizar_obrigacoes_clientes(p_clientes uuid[])
returns table (vinculados int, pausados int)
language plpgsql security definer set search_path = public as $$
declare n_v int := 0; n_p int := 0; k int;
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;

  with alvo as (
    select c.id as cliente_id, o.id as obrigacao_id
    from public.clientes c
    cross join public.obrigacoes o
    where c.id = any (p_clientes) and c.status = 'ativo' and o.ativa and o.frequencia <> 'E'
      and (cardinality(o.regimes) > 0 or cardinality(o.particularidades_todas) > 0 or cardinality(o.particularidades_alguma) > 0)
      and public.cliente_atende_obrigacao(o, c.id, c.regime_tributario)
  ), ins as (
    insert into public.cliente_obrigacoes (cliente_id, obrigacao_id, ativa)
    select cliente_id, obrigacao_id, true from alvo
    on conflict (cliente_id, obrigacao_id) do update set ativa = true
    where public.cliente_obrigacoes.ativa = false
    returning 1
  )
  select count(*) into n_v from ins;

  update public.cliente_obrigacoes co set ativa = false
    from public.obrigacoes o, public.clientes c
   where co.obrigacao_id = o.id and c.id = co.cliente_id and co.cliente_id = any (p_clientes) and co.ativa
     and (cardinality(o.regimes) > 0 or cardinality(o.particularidades_todas) > 0 or cardinality(o.particularidades_alguma) > 0)
     and not public.cliente_atende_obrigacao(o, c.id, c.regime_tributario);
  get diagnostics k = row_count;
  n_p := k;
  return query select n_v, n_p;
end $$;
grant execute on function public.sincronizar_obrigacoes_clientes(uuid[]) to authenticated;

-- Aplica um perfil a várias empresas de uma vez (campos nulos = não mexe).
create or replace function public.aplicar_perfil_clientes(
  p_clientes uuid[], p_regime text default null, p_tipo_cliente text default null, p_status text default null,
  p_adicionar uuid[] default '{}', p_remover uuid[] default '{}', p_sincronizar boolean default true
) returns table (empresas int, vinculados int, pausados int)
language plpgsql security definer set search_path = public as $$
declare n int; v int := 0; p int := 0;
begin
  if not public.eh_admin() then raise exception 'Apenas administradores'; end if;
  update public.clientes
     set regime_tributario = coalesce(p_regime, regime_tributario),
         tipo_cliente = coalesce(p_tipo_cliente, tipo_cliente),
         status = coalesce(p_status, status)
   where id = any (p_clientes);
  get diagnostics n = row_count;

  insert into public.cliente_particularidades (cliente_id, particularidade_id)
  select c, pa from unnest(p_clientes) c cross join unnest(coalesce(p_adicionar, '{}')) pa
  on conflict do nothing;
  delete from public.cliente_particularidades
   where cliente_id = any (p_clientes) and particularidade_id = any (coalesce(p_remover, '{}'));

  if p_sincronizar then
    select s.vinculados, s.pausados into v, p from public.sincronizar_obrigacoes_clientes(p_clientes) s;
  end if;
  return query select n, v, p;
end $$;
grant execute on function public.aplicar_perfil_clientes(uuid[], text, text, text, uuid[], uuid[], boolean) to authenticated;

-- ===== migrations/20261116120000_blocos_mapa.sql
-- Blocos do mapa de obrigações: grupos de colunas que abrem e recolhem (ex.: ISS),
-- criados pela equipe, por departamento.
create table if not exists public.mapa_blocos (
  id uuid primary key default gen_random_uuid(),
  departamento_id uuid not null references public.departamentos(id) on delete cascade,
  nome text not null,
  ordem int not null default 0,
  obrigacoes uuid[] not null default '{}',
  criado_em timestamptz not null default now()
);
create index if not exists mapa_blocos_depto_idx on public.mapa_blocos (departamento_id);

alter table public.mapa_blocos enable row level security;
drop policy if exists mapa_blocos_leitura on public.mapa_blocos;
create policy mapa_blocos_leitura on public.mapa_blocos for select to authenticated
  using ((select public.usuario_ativo()));
drop policy if exists mapa_blocos_escrita on public.mapa_blocos;
create policy mapa_blocos_escrita on public.mapa_blocos for all to authenticated
  using ((select public.eh_admin()) or departamento_id in (select public.meus_departamentos()))
  with check ((select public.eh_admin()) or departamento_id in (select public.meus_departamentos()));

-- Coloca uma obrigação num bloco (tirando de qualquer outro do mesmo departamento); p_bloco nulo = tira do bloco.
create or replace function public.mover_para_bloco(p_departamento uuid, p_obrigacao uuid, p_bloco uuid)
returns void language sql security invoker set search_path = public as $$
  update public.mapa_blocos set obrigacoes = array_remove(obrigacoes, p_obrigacao)
   where departamento_id = p_departamento and p_obrigacao = any (obrigacoes);
  update public.mapa_blocos set obrigacoes = array_append(obrigacoes, p_obrigacao)
   where id = p_bloco and not (p_obrigacao = any (obrigacoes));
$$;
grant execute on function public.mover_para_bloco(uuid, uuid, uuid) to authenticated;

-- Bloco "ISS" já pronto no Fiscal, com todas as obrigações de ISS (inclui Giss Online)
insert into public.mapa_blocos (departamento_id, nome, ordem, obrigacoes)
select d.id, 'ISS', 1, array_agg(o.id order by o.nome)
from public.departamentos d
join public.obrigacoes o on o.departamento_id = d.id and o.nome ~* '(^|[^a-z])g?iss([^a-z]|$)'
where d.nome = 'Fiscal'
  and not exists (select 1 from public.mapa_blocos b where b.departamento_id = d.id and b.nome = 'ISS')
group by d.id;

