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

As regras de negócio pesadas ficam no banco, em `supabase/migrations`:
- `gerar_tarefas(competência)`: gera as tarefas sem duplicar
- `calcular_vencimento`: calcula a data de vencimento
- `concluir_tarefa`, `dispensar_tarefa` e as outras ações
- políticas de RLS: quem vê o quê

## Como colocar no ar (primeira vez)

1. **Crie um projeto grátis** em [supabase.com](https://supabase.com) (região São Paulo).
2. **Rode o banco:** no Supabase, abra **SQL Editor**, cole e execute, nesta ordem:
   1. `supabase/migrations/20261113000000_fase1.sql`
   2. `supabase/seed.sql` (departamentos, feriados 2026–2027 e obrigações de exemplo)
3. **Chaves:** em **Project Settings → API**, copie a *Project URL* e a *Publishable key*. Coloque
   as duas no arquivo `.env.local` na raiz do projeto, no formato de `.env.example`.
4. **Rode o sistema:**
   ```bash
   npm install
   npm run dev
   ```
   Abra http://localhost:3000.
5. **Crie a sua conta** em "Criar conta da equipe". **A primeira conta vira administrador**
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

- **Fase 2:** anexos (Supabase Storage), calendário, gráficos de produtividade, importação de
  clientes por planilha e geração automática mensal (cron).
- **Fase 3:** portal do cliente (envio de documentos por link), notificações por e-mail e publicação na Vercel.
