# Importação do G-Click

Scripts usados em 13/11/2026 para trazer clientes e o histórico de tarefas do G-Click.
**Os arquivos gerados (.json/.sql) contêm dados de clientes: não os coloque no Git.**

Entradas (exportadas do G-Click):
- Clientes: *Cadastros → Clientes → Exportar* (`Clientes_AAAA-MM-DD.xlsx`)
- Tarefas: *Relatórios → Tarefas → Exportar Excel* (`Tarefas_AAAA-MM-DD.xlsx`)

Ordem (Node, a partir da raiz do projeto; `EXCELJS=./node_modules/exceljs`):

```bash
node scripts/importacao-gclick/0-gerar-sql-clientes.cjs Clientes.xlsx $EXCELJS saida/clientes.sql
node scripts/importacao-gclick/1-ler-tarefas.cjs Tarefas.xlsx $EXCELJS saida/tarefas.json
node scripts/importacao-gclick/2-catalogo-obrigacoes.cjs saida/tarefas.json saida/catalogo.json
node scripts/importacao-gclick/3-perfil-clientes.cjs saida/tarefas.json saida/catalogo.json Clientes.xlsx $EXCELJS saida/perfis.json
node scripts/importacao-gclick/4-gerar-sql.cjs saida/tarefas.json saida/catalogo.json saida/perfis.json saida/
```

Depois rode no SQL Editor do Supabase, nesta ordem:
1. `clientes.sql`
2. `t1_catalogo_perfis.sql`
3. todos os `t2_tarefas_loteNN.sql`
4. `t3_transformar.sql`
5. `truncate public._import_tarefas;`

Tudo é idempotente: rodar de novo não duplica clientes, obrigações, vínculos nem tarefas.

Como o perfil é deduzido (`3-perfil-clientes.cjs`):
- **Regime** pelas obrigações ativas. Por exemplo: DAS/DEFIS → Simples; CSLL/IRPJ-LP ou PIS/COFINS → Presumido;
  LR → Real; DAS MEI → MEI. Com mais de um regime no histórico, vale o mais recente.
- **Particularidades:** ISS/Giss/NF Serviço → Prestador de serviço; ICMS/EFD ICMS-IPI/NF Comércio → Comércio;
  IPI → Indústria; Folha/Adiantamento/13º/Benefícios → Tem funcionários; Folha Só Pró-labore → Só pró-labore;
  Folha Doméstica → Empregador doméstico; EFD Reinf (Ativo) → Retenções na fonte.
- **Vínculos:** obrigações com tarefa vencendo a partir de 01/08/2026 (mensais) ou 01/11/2025 (anuais,
  semestrais e trimestrais).
