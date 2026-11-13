# Rotina do Escritório

Sistema interno do escritório contábil: obrigações, tarefas recorrentes por cliente, equipe e
departamentos. Modelo de dados e decisões em [`docs/modelo-de-dados.md`](docs/modelo-de-dados.md).

**Stack:** Next.js 16 (App Router) · Supabase (Postgres, Auth, RLS) · Tailwind CSS 4.

## Fase 1 — o que já existe

| Tela | O que faz |
|---|---|
| **Painel** (`/`) | Atrasadas, vencem hoje, próximos 7 dias, aguardando revisão e as suas tarefas |
| **Tarefas** | Lista com filtros (situação, departamento, responsável, competência), botão **Gerar tarefas da competência**, nova solicitação |
| **Ficha da tarefa** | Checklist, histórico, concluir, enviar para revisão e finalizar, prorrogar, dispensar com justificativa, reabrir, pendência e responsável |
| **Clientes** | Cadastro completo, particularidades, responsáveis por departamento, contatos, obrigações vinculadas |
| **Obrigações** | Modelos com frequência, regra de vencimento (dia corrido ou útil, antecipar ou postergar, sábado, domingo e feriado), meta, checklist e regras automáticas por regime e particularidade |
| **Equipe** | Liberação de contas, administradores, cargos, departamentos e as 5 permissões por departamento |
| **Feriados** | Nacionais, estaduais e municipais (usados no cálculo de dias úteis) |

## Fase 2 — o que entrou

| Recurso | Onde |
|---|---|
| **Anexos** nas tarefas (até 25 MB, vários de uma vez, ligados a uma atividade do checklist) | Ficha da tarefa |
| **Calendário** mensal de vencimentos, com feriados e filtro por pessoa e departamento | `/calendario` |
| **Relatórios**: performance mensal (gráfico), produtividade por pessoa e por departamento, % no prazo | `/relatorios` |
| **Importação de clientes** por Excel ou CSV (aceita o export do G-Click), com conferência antes de gravar | Clientes → Importar planilha |
| **Geração automática**: todo dia 1º às 6h gera as tarefas da competência anterior | `pg_cron` no Supabase |

Os anexos sobem direto do navegador para o Supabase Storage, no bucket privado `anexos`. A
permissão segue a mesma regra das tarefas.

As regras de negócio pesadas ficam no banco, em `supabase/migrations`:
- `gerar_tarefas(competência)`: gera as tarefas sem duplicar
- `calcular_vencimento`: calcula a data de vencimento
- `concluir_tarefa`, `dispensar_tarefa` e as outras ações
- políticas de RLS: quem vê o quê

## Como colocar no ar (primeira vez)

1. **Crie um projeto grátis** em [supabase.com](https://supabase.com) (região São Paulo).
2. **Ative o agendador:** em **Database → Extensions**, ligue o `pg_cron`.
3. **Rode o banco:** no Supabase, abra **SQL Editor**, cole e execute, nesta ordem:
   1. `supabase/migrations/20261113000000_fase1.sql`
   2. `supabase/migrations/20261113010000_fase2.sql` (anexos, relatórios e geração automática)
   3. `supabase/seed.sql` (departamentos, feriados 2026–2027 e obrigações de exemplo)
4. **Chaves:** em **Project Settings → API**, copie a *Project URL* e a *Publishable key*. Coloque
   as duas no arquivo `.env.local` na raiz do projeto, no formato de `.env.example`.
5. **Rode o sistema:**
   ```bash
   npm install
   npm run dev
   ```
   Abra http://localhost:3000.
6. **Crie a sua conta** em "Criar conta da equipe". **A primeira conta vira administrador**
   automaticamente. As próximas ficam aguardando você liberar em **Equipe**.
   - Para não precisar confirmar e-mail nos testes, desligue em **Authentication → Sign In / Providers →
     Email → Confirm email**.
   - Depois que a equipe toda tiver conta, desative novos cadastros em
     **Authentication → Sign In / Providers → Allow new users to sign up**.

## Uso no dia a dia

1. **Obrigações:** confira as obrigações de exemplo (os **vencimentos precisam ser validados** pela
   equipe) e cadastre as que faltam.
2. **Clientes:** cadastre os clientes e marque o regime e as particularidades.
3. **Obrigações → Aplicar regras aos clientes:** vincula cada obrigação aos clientes certos. Vínculos
   manuais podem ser feitos na ficha do cliente.
4. **Clientes → Responsáveis por departamento:** define quem recebe as tarefas.
5. **Tarefas → Gerar:** escolha a competência (ex.: 10/2026) e gere as tarefas do mês.

## Próximas fases

- **Fase 3:** portal do cliente (envio de documentos por link), notificações por e-mail, apontamento de horas e publicação na Vercel.
