# Modelo de dados — sistema de rotina do escritório

Base: engenharia reversa do front-end do Omie.G-Click (Angular 22.2.1, backend Java/Spring em
`g3api-prod.gclick.com.br`), feita em 13/11/2026 com o REA. O objetivo é **cobrir as mesmas
necessidades** do escritório com um modelo próprio (Supabase/Postgres), não copiar o produto.

Arquivos brutos da pesquisa: [`pesquisa-gclick/`](pesquisa-gclick/)
- `enums-colunas-campos.json`: enums, colunas de tabelas, permissões e campos de formulário achados no código
- `caminhos-api.txt`: padrões de URL da API
- `formato-respostas-api.json`: formato (sem valores) das respostas capturadas na sessão logada

> **O que NÃO foi obtido:** o catálogo de obrigações em si (nomes, regras de vencimento de cada
> uma) fica no servidor deles, não no código. A tela de configuração de obrigações passa pelo
> sistema legado (`app.gclick.com.br`) e a lista não carregou na captura. Ver "Próximos passos".

---

## 1. Visão geral

```
Departamentos ─┬─ Usuários (cargo, supervisor, permissões por depto.)
               │
Obrigações (modelos) ── Atividades-modelo (checklist)
      │
      └── Cliente × Obrigação (quais clientes têm qual obrigação, responsável exclusivo)
                │
Clientes ───────┴── geração mensal ──▶ Tarefas ── Atividades, Andamentos, Anexos
   │                                      │
   └── Contatos, Grupos, Responsáveis      └── Portal do cliente (documentos, publicação)
```

O coração é: **obrigação-modelo + regras de aplicabilidade + calendário → tarefas por cliente e competência.**

## 2. Enumerações (confirmadas no código do G-Click)

### Frequência da obrigação
| Código | Nome |
|---|---|
| `D` | Diário |
| `L` | Semanal |
| `M` | Mensal |
| `B` | Bimestral |
| `T` | Trimestral |
| `2` | Trimestral 2 cotas |
| `3` | Trimestral 3 cotas |
| `4` | Quadrimestral |
| `S` | Semestral |
| `A` | Anual |
| `E` | Esporádica (aberta manualmente) |

> No G-Click, tarefas de cota trazem "COTA 1/2/3" no assunto, e a competência é exibida conforme a frequência.

### Tipo (categoria) de tarefa
`Obrigação`, `Solicitação`, `Cobrança`, `Certificado Digital`, `Agendamento`, `Observação do cliente`.
Também existem os módulos `Processo`, `Fluxo` (cascata), `Kanban`, `ValidaPDF` e `Regra de e-mail`.

**Fase 1:** só Obrigação e Solicitação.

### Situação da tarefa (filtros do painel)
`Em aberto`, `Atrasadas`, `Pendentes`, `Concluídas`, mais `Ação`, `Atenção`, `Finalizada` e `Dispensada`.
A situação é **calculada** a partir das datas (ação, meta, vencimento, conclusão). Só "dispensada"
é gravada como estado.

### Status de solicitação
`Solicitado`, `Iniciado`, `Aguardando resposta`, `Impedimento`, `Concluído`.

### Papéis de usuário numa tarefa
`Criador`, `Responsável`, `Autorizador`, `Convidado`, `Concluidor` (marcou concluída), `Finalizador` (encerrou).

### Tipos de atividade (itens dentro da tarefa)
| Código G-Click | Tipo | Uso |
|---|---|---|
| `Z` | Avulso | texto livre |
| `C` | Checklist | marcar feito |
| `A` | Arquivo | anexar 1 arquivo |
| `V` | Arquivo com validação | anexo conferido (ex.: PDF de guia) |
| `H` | Arquivo com nome padrão | |
| `N` | Vários arquivos | |
| `D` | DARF / guia | código de barras, valor, vencimento |
| `P` | PDF | |
| `E` | E-mail | envio ao cliente |
| `W` | Notificação | |
| `S` | Etapa | marco do fluxo |
| `B` / `F` / `G` | Valor inteiro / decimal / texto | ex.: valor do imposto apurado |

### Tipo de inscrição do cliente
`CNPJ`, `CPF`, `CEI`, `Sem registro`.

### Tipo de andamento (histórico)
`Cliente`, `Usuário`, `Atendimento`, `Arquivo`, `E-mail` (entregue/aberto/respondido/devolvido…),
`Sistema`, `Agendamento`, `Retificadora`, `Financeiro`, `Tempo aproximado`.

### Permissões por departamento
- Pode acessar todas as tarefas
- Pode dispensar obrigações
- Pode abrir obrigações esporádicas
- Pode autorizar solicitações
- Pode definir responsável nas solicitações

## 3. Tabelas (Postgres / Supabase)

Convenções: `id uuid`, `criado_em` / `atualizado_em timestamptz`, exclusão lógica com `ativo`.
O escritório é um só (single-tenant). Se um dia virar produto, entra `escritorio_id` em tudo.

### Equipe
**cargos**: nome, inicio_expediente, fim_expediente, pode_acessar_sabado, pode_acessar_domingo

**usuarios** (ligado a `auth.users`): nome, apelido, email, telefone, nascimento, cargo_id,
supervisor_id → usuarios, admin bool, ativo, foto_url, ultimo_login

**departamentos**: nome, supervisor_id → usuarios, ativo

**usuario_departamentos**: usuario_id, departamento_id, as 5 permissões acima (bool)

**times**: nome; **time_usuarios**: time_id, usuario_id

### Clientes
**clientes**: tipo_inscricao, inscricao (CNPJ/CPF), razao_social, apelido, codigo_sistema (id no ERP contábil),
tipo_cliente, status (ativo/inativo/…), status_complementar_id, **regime_tributario**
(MEI, Simples Nacional, Lucro Presumido, Lucro Real, Imune/Isenta, Pessoa Física), data_inicio,
data_fim, data_nascimento (PF) ou data de abertura (PJ), honorario numeric, responsavel_legal_nome,
responsavel_legal_inscricao, endereço (cep, rua, numero, complemento, bairro, cidade, uf, pais), observacoes

**status_complementares**: nome (ex.: "Em encerramento", "Inadimplente")

**cliente_contatos**: cliente_id, nome, email, telefone, whatsapp, categorias text[]
(Financeiro, Fiscal, DP…); **categorias_contato**: nome

**grupos_clientes** + **cliente_grupos** (N:N)

**particularidades**: nome (ex.: "Tem funcionários", "Prestador de serviço", "ICMS", "ISS",
"Folha com pró-labore") + **cliente_particularidades** (N:N). *É o que decide quais obrigações se
aplicam: no G-Click, os filtros usam particularidades com E/OU.*

**cliente_responsaveis**: cliente_id, departamento_id, usuario_id (o responsável pelo cliente em cada depto.)

**cliente_campos_adicionais**: cliente_id, nome, valor, ordem

**visibilidades** (opcional, fase 2): restringe quais usuários veem certos clientes

### Obrigações (modelos)
**obrigacoes**:
- nome (ex.: "DCTFWeb"), sigla, descricao, departamento_id
- frequencia (enum acima), meses text[] (para anual/semestral: em qual mês)
- **regra de vencimento:** dia_vencimento int, tipo_dia (`corrido` | `util`), mes_vencimento_relativo
  int (0 = mesmo mês da competência, 1 = mês seguinte…)
- **ajuste em dia não útil:** permite_sabado, permite_domingo, permite_feriado (bool) e
  ajuste (`antecipar` | `postergar`)
- **meta interna:** dias_meta_antes int (data meta = vencimento − N dias úteis)
- **data de ação:** dias_acao_antes int (quando a tarefa aparece no painel)
- gera_multa bool, exige_revisao bool, tempo_estimado_min int
- notificar_email_ao_abrir, notificar_email_ao_finalizar (bool)
- publicar_no_portal bool (o cliente vê a tarefa e a guia)
- **aplicabilidade:** regimes text[], tipos_cliente text[], particularidades_e uuid[], particularidades_ou uuid[]
- ativa

**obrigacao_atividades** (modelo do checklist): obrigacao_id, ordem, tipo (enum de atividades), titulo, obrigatoria

**cliente_obrigacoes**: cliente_id, obrigacao_id, responsavel_exclusivo_id → usuarios (null = usa o
responsável do depto.), ativa, inicio_competencia, fim_competencia.
*Pode ser gerada pelas regras de aplicabilidade e depois ajustada à mão.*

**feriados**: data, nome, abrangencia (`nacional` | `estadual` | `municipal`), uf, cidade

### Tarefas
**tarefas**:
- tipo (`obrigacao` | `solicitacao`), obrigacao_id, cliente_id, departamento_id
- assunto, descricao, **competencia** date (1º dia do mês de referência)
- datas: data_acao, data_meta, data_vencimento, data_conclusao, data_finalizacao, criado_em
- estado: `aberta` | `concluida` | `finalizada` | `dispensada` (a situação "atrasada/pendente" é calculada)
- status_solicitacao (só para solicitação)
- criador_id, responsavel_exclusivo_id, autorizador_id, concluidor_id, finalizador_id
- pendencia text (o que está travando, ex.: "aguardando extrato do cliente")
- justificativa_dispensa, prorrogada_de date
- tarefa_vinculada_id → tarefas
- publicada_no_portal bool
- **único:** (obrigacao_id, cliente_id, competencia), para não gerar duas vezes

**tarefa_responsaveis** / **tarefa_convidados**: tarefa_id, usuario_id

**tarefa_atividades**: tarefa_id, ordem, tipo, titulo, feita bool, valor_texto, valor_numero,
arquivo_id, feita_por, feita_em

**tarefa_andamentos** (histórico, inclusive o automático): tarefa_id, tipo, texto, usuario_id, criado_em

**anexos**: tarefa_id, nome, caminho no Storage, tamanho, mime, enviado_por (usuário ou cliente)

**apontamentos_tempo** (fase 2): tarefa_id, usuario_id, categoria_tempo_id, inicio, fim, duracao_min

### Ações em lote (endpoints do G-Click → nossas funções)
| G-Click | Nosso sistema |
|---|---|
| `/acao/tarefas/gerar` | gerar tarefas da competência (manual + agendado todo mês) |
| `/acao/tarefas/prorrogar` | prorrogar vencimento/meta (registra andamento) |
| `/acao/tarefas/dispensar` | dispensar com justificativa (exige permissão) |
| `/acao/tarefas/excluir` | excluir (só admin) |
| `/acao/tarefas/restringir` | restringir visibilidade |
| `/acao/alterar/departamentos` | mover tarefas de departamento |
| `/acao/alterar/responsavelexclusivo` | trocar responsável em lote |
| `/acao/realizar/atividades` / `baixar-atividades` | concluir atividades em lote |
| reabrir | reabrir concluída/dispensada |
| transferir clientes | passar a carteira de um usuário para outro |

### Portal do cliente (fase 3)
**portal_usuarios**: cliente_id, nome, email, ativo (o "Visão do Cliente" do G-Click)

**solicitacoes_documento**: cliente_id, token (link `/public/solicitacao-documentos/:cliente/:token`),
descricao, expira_em, status

**portal_personalizacao**: logo, cores, subdomínio

### Auditoria
**auditoria**: usuario_id, entidade (usuario, departamento, cliente, obrigacao, tarefa…), entidade_id,
acao (`criar` | `editar` | `remover`), antes jsonb, depois jsonb, criado_em

## 4. Regras de negócio principais

1. **Geração mensal:** para cada `cliente_obrigacoes` ativa cuja frequência cai na competência,
   cria a tarefa (se ainda não existir) com as atividades copiadas do modelo.
2. **Cálculo do vencimento:** dia e mês relativo → se não for dia permitido (fim de semana ou
   feriado), antecipa ou posterga até o dia útil. A meta e a data de ação são contadas para trás.
3. **Situação calculada:**
   - `dispensada` e `finalizada` vêm do estado
   - `concluida` = tem data_conclusao
   - `atrasada` = hoje > data_vencimento
   - `atenção` = hoje > data_meta
   - `ação` = hoje ≥ data_acao
   - `em aberto` = o resto
4. **Responsável efetivo:** responsável exclusivo da cliente_obrigacao, senão o responsável do
   cliente naquele departamento.
5. **Visibilidade:** o usuário vê as tarefas dos departamentos dele. Com "pode acessar todas as
   tarefas", vê tudo. Admin vê tudo. Implementado com Row Level Security no Supabase.
6. **Todo** prorrogar, dispensar, concluir, reabrir ou trocar de responsável gera um andamento
   automático do tipo `sistema`.

## 5. Dashboard (dados que o G-Click exibe)

- Totais: em aberto, atrasadas, pendentes, concluídas
- Vence hoje, atrasadas, concluídas por usuário (produtividade)
- Performance mensal (no prazo × atrasadas por mês)
- Tarefas que geram multa e que exigem revisão
- Aniversariantes do dia (clientes e equipe)
- Horas apontadas no mês por usuário

Relatórios existentes no G-Click: Agenda, Andamentos, Auditoria, Avaliação, Certificado Digital,
Clientes, Contatos, Detalhamento, E-mails, Financeiro, Produtividade, Tarefas, Performance Mensal.

## 6. Integrações que o G-Click oferece (referência futura)

ERPs contábeis: Domínio, Fortes, SCI, Onvio, Alterdata/eContador, Questor Zen, Nasajon,
Fiscontech, Arivo, Otranto. Também Omie (ERP financeiro e CRM), Digisac (WhatsApp),
consulta e-CAC, PipeRun e OneFlow. Fora da fase 1.

## 7. Próximos passos

- **Catálogo de obrigações:** montar a lista inicial (DAS, DCTFWeb, EFD-Reinf, eSocial/folha,
  FGTS Digital, SPED Fiscal, EFD-Contribuições, DEFIS, ECD, ECF, DIRF/sucessoras,
  obrigações municipais de ISS e estaduais de ICMS…) com dias de vencimento **conferidos
  pela equipe contábil**. Se o G-Click permitir exportar a configuração de obrigações em
  Excel, importamos direto dessa planilha.
- **Clientes:** importar pela planilha de exportação de clientes do G-Click (as colunas estão
  listadas em `enums-colunas-campos.json`).
- Criar o projeto Next.js + Supabase e as migrações SQL deste modelo.
