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
begin;

create table if not exists public._backup_tarefas_fora_nov as select * from public.tarefas where false;
create table if not exists public._backup_atividades_fora_nov as select * from public.tarefa_atividades where false;
create table if not exists public._backup_andamentos_fora_nov as select * from public.tarefa_andamentos where false;
create table if not exists public._backup_anexos_fora_nov as select * from public.anexos where false;
alter table public._backup_tarefas_fora_nov enable row level security;
alter table public._backup_atividades_fora_nov enable row level security;
alter table public._backup_andamentos_fora_nov enable row level security;
alter table public._backup_anexos_fora_nov enable row level security;

create temporary table _fora on commit drop as
  select id from public.tarefas
  where data_vencimento is null or data_vencimento not between '2026-11-01' and '2026-11-30';

insert into public._backup_tarefas_fora_nov select t.* from public.tarefas t join _fora f on f.id = t.id;
insert into public._backup_atividades_fora_nov select x.* from public.tarefa_atividades x join _fora f on f.id = x.tarefa_id;
insert into public._backup_andamentos_fora_nov select x.* from public.tarefa_andamentos x join _fora f on f.id = x.tarefa_id;
insert into public._backup_anexos_fora_nov select x.* from public.anexos x join _fora f on f.id = x.tarefa_id;

-- tarefas vinculadas a uma tarefa apagada perdem só o vínculo
update public.tarefas set tarefa_vinculada_id = null where tarefa_vinculada_id in (select id from _fora);
delete from public.tarefas t using _fora f where t.id = f.id;

commit;

select (select count(*) from public._backup_tarefas_fora_nov) as copiadas_e_apagadas,
       (select count(*) from public._backup_anexos_fora_nov) as anexos_copiados,
       (select count(*) from public.tarefas) as tarefas_restantes,
       (select count(*) from public.tarefas where data_vencimento not between '2026-11-01' and '2026-11-30') as fora_de_novembro,
       (select min(data_vencimento) || ' a ' || max(data_vencimento) from public.tarefas) as faixa_vencimento;
