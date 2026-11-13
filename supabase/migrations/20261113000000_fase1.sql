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
