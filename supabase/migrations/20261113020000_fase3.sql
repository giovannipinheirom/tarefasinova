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
