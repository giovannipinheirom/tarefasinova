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
