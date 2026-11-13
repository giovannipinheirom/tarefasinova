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
