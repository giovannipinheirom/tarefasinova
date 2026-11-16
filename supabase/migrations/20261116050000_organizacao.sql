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
create temporary table _modelo (grupo text, ordem int, tipo char(1), titulo text, obrigatoria boolean) on commit drop;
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

create temporary table _grupo on commit drop as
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
