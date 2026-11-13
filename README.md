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

## Fase 3 — o que entrou

| Recurso | Onde |
|---|---|
| **Portal do cliente**: link seguro, sem login, para o cliente enviar documentos (vários arquivos, até 25 MB) e baixar as guias publicadas | `/portal/<token>` |
| **Pedidos de documentos**: lista do que pedir, prazo, envio do link por **WhatsApp**, **e-mail** ou copiar; a tarefa fica com a pendência "Aguardando cliente" até o envio | Fichas do cliente e da tarefa |
| **Publicar no portal**: as guias anexadas à tarefa aparecem para o cliente baixar | Ficha da tarefa |
| **Apontamento de horas** por tarefa ("45", "1:30", "2h"), com categorias | Ficha da tarefa |
| **Horas nos relatórios**: por pessoa e por cliente, com **R$ por hora** (honorário ÷ horas) | `/relatorios` |
| **Configurações**: nome, contato e endereço público do escritório, categorias de horas e histórico da geração automática | `/configuracoes` |

O portal não usa login. Ele funciona com um token aleatório de 48 caracteres por pedido, que
expira na data definida ou quando a equipe encerra o pedido. O cliente só consegue enviar arquivos
para o próprio pedido e só baixa o que foi publicado para ele. Isso é garantido por funções e
políticas no banco, não só pela tela.

## Fase 4 — clientes do G-Click, perfil e departamentos

- **353 clientes importados** do export do G-Click (`Clientes_2026-11-13.xlsx`). Os 15 clientes-modelo
  "Exemplo" foram ignorados. Origem marcada como `gclick`.
  - Regime inferido só quando é seguro: CPF → Pessoa Física (156) e CNPJ com nome no padrão MEI → MEI (1).
  - **Os demais estão "sem regime" e precisam ser classificados.**
- **Filtro de departamento** no menu lateral (Fiscal, Contábil, Pessoal (Folha)…). Ele vale para Painel,
  Tarefas, Calendário, Relatórios, Obrigações e a lista/ficha de clientes. Quem pertence só a um
  departamento vê só o seu, e isso é garantido no banco (RLS), não só na tela.
- **Ficha do cliente → Obrigações e tarefas:** lista por departamento para marcar o que o cliente tem,
  com responsável exclusivo e observação. Também mostra as **sugeridas pelo perfil** (regime + particularidades).
- **Lista de clientes → Editar em lote:** marque vários clientes e defina regime, particularidade, status,
  responsável de um departamento, uma obrigação ou "vincular sugeridas".
- **Perfis no estilo G-Click** (regime × atividade): particularidades Comércio, Indústria, Prestador
  de serviço, Empregador doméstico e Profissional liberal (PF).
- Importar planilha agora aceita o export do G-Click direto, inclusive os status Suspenso e Desativado e o status complementar.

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
   3. `supabase/migrations/20261113020000_fase3.sql` (portal do cliente, horas e configurações)
   4. `supabase/migrations/20261113030000_fase4_perfis_departamentos.sql` (perfil e filtro por departamento)
   5. `supabase/seed.sql` (departamentos, feriados 2026–2027 e obrigações de exemplo)

   > O projeto **rotina-escritorio** (São Paulo) já foi criado e configurado assim em 13/11/2026.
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

## Publicar na internet (Vercel)

1. Envie o código para um repositório **privado** no GitHub.
2. Em [vercel.com](https://vercel.com), importe o repositório e cadastre as duas variáveis do
   `.env.local` (`NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
3. Depois do deploy:
   - No Supabase, em **Authentication → URL Configuration**, troque o *Site URL* pelo endereço da Vercel.
   - No sistema, em **Configurações**, preencha o *Endereço público*. Os links do portal passam a usar esse endereço.

## Próximos passos possíveis

- Envio automático de e-mails pelo próprio sistema (hoje o e-mail abre no programa de e-mail de quem envia).
- Resumo diário por e-mail para a equipe com o que vence no dia.
- Integração com o sistema contábil (Domínio, Alterdata, etc.).
