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
