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
