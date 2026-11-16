import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Campo, Cartao, Celula, LinkBotao, Marcador, Selecao, Selo, Tabela, Vazio } from "@/components/ui";
import { MarcarTodos } from "@/components/marcar-todos";
import { REGIMES, STATUS_CLIENTE } from "@/lib/dominio";
import { documento, um } from "@/lib/formato";
import { departamentoAtivo } from "@/lib/departamento";
import { editarEmLote } from "./actions";

export const metadata = { title: "Clientes" };

type Rel<T> = T | T[] | null;
type LinhaCliente = {
  id: string;
  tipo_inscricao: string;
  inscricao: string | null;
  razao_social: string;
  apelido: string | null;
  regime_tributario: string | null;
  status: string;
  tipo_cliente: string | null;
  codigo_sistema: string | null;
  cliente_particularidades: { particularidades: Rel<{ nome: string }> }[] | null;
  cliente_obrigacoes: { obrigacao_id: string; ativa: boolean }[] | null;
  cliente_responsaveis: { departamento_id: string; usuarios: Rel<{ nome: string }> }[] | null;
};

function p(sp: Record<string, string | string[] | undefined>, k: string, padrao = "") {
  const v = sp[k];
  return typeof v === "string" ? v : padrao;
}

export default async function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const dep = await departamentoAtivo();
  const busca = p(sp, "q").trim();
  const status = p(sp, "status", "ativo");
  const regime = p(sp, "regime");
  const part = p(sp, "part");
  const tipo = p(sp, "tipo");

  const supabase = await createClient();
  const colunas: string = [
    "id, tipo_inscricao, inscricao, razao_social, apelido, regime_tributario, status, tipo_cliente, codigo_sistema",
    part ? "filtro:cliente_particularidades!inner(particularidade_id)" : null,
    "cliente_particularidades(particularidades(nome))",
    "cliente_obrigacoes(obrigacao_id, ativa)",
    "cliente_responsaveis(departamento_id, usuarios(nome))",
  ]
    .filter(Boolean)
    .join(", ");
  let q = supabase.from("clientes").select(colunas).order("razao_social").limit(1000);
  if (status) q = q.eq("status", status);
  if (regime === "_sem") q = q.is("regime_tributario", null);
  else if (regime) q = q.eq("regime_tributario", regime);
  if (part) q = q.eq("filtro.particularidade_id", part);
  if (tipo) q = q.eq("tipo_cliente", tipo);
  if (busca) {
    const s = busca.replace(/[%,()]/g, " ");
    const digitos = busca.replace(/\D/g, "");
    q = q.or(
      [`razao_social.ilike.%${s}%`, `apelido.ilike.%${s}%`, `codigo_sistema.ilike.%${s}%`, digitos.length >= 3 ? `inscricao.ilike.%${digitos}%` : null]
        .filter(Boolean)
        .join(","),
    );
  }

  const [{ data: linhas, error }, { data: parts }, { data: usuarios }, { data: obrigacoesDepto }] = await Promise.all([
    q,
    supabase.from("particularidades").select("id, nome").order("nome"),
    supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome"),
    (() => {
      const oq = supabase.from("obrigacoes").select("id, nome, departamento_id").eq("ativa", true).order("nome");
      return dep.todos ? oq : oq.in("departamento_id", dep.ids.length ? dep.ids : ["00000000-0000-0000-0000-000000000000"]);
    })(),
  ]);
  const clientes = (linhas ?? []) as unknown as LinhaCliente[];
  const idsObrDepto = new Set((obrigacoesDepto ?? []).map((o) => o.id));
  const voltar = `/clientes?${new URLSearchParams(Object.entries({ q: busca, status, regime, part, tipo }).filter(([, v]) => v)).toString()}`;

  return (
    <>
      <Cabecalho
        titulo="Clientes"
        subtitulo={`${clientes?.length ?? 0} cliente(s)${dep.nome ? ` · obrigações e responsável do ${dep.nome}` : ""}`}
        acoes={
          eu.admin && (
            <>
              <LinkBotao href="/clientes/perfil" variante="secundario">Perfil em lote (planilha)</LinkBotao>
              <LinkBotao href="/clientes/importar" variante="secundario">Importar clientes</LinkBotao>
              <LinkBotao href="/clientes/novo">Novo cliente</LinkBotao>
            </>
          )
        }
      />
      <Aviso erro={sp.erro ?? error?.message} ok={sp.ok} />

      <form className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
        <Campo rotulo="Buscar" name="q" defaultValue={busca} placeholder="Nome, CNPJ/CPF ou código" />
        <Selecao rotulo="Status" name="status" opcoes={STATUS_CLIENTE} vazio="Todos" defaultValue={status} />
        <Selecao rotulo="Regime" name="regime" opcoes={[["_sem", "— sem regime —"], ...Object.entries(REGIMES)]} vazio="Todos" defaultValue={regime} />
        <Selecao rotulo="Particularidade" name="part" opcoes={(parts ?? []).map((x) => [x.id, x.nome] as [string, string])} vazio="Todas" defaultValue={part} />
        <Selecao rotulo="Tipo" name="tipo" opcoes={{ Fixo: "Fixo", Eventual: "Eventual" }} vazio="Todos" defaultValue={tipo} />
        <Botao variante="secundario">Filtrar</Botao>
      </form>

      {eu.admin && (clientes?.length ?? 0) > 0 && (
        <div className="mb-4">
          <Cartao titulo="Editar em lote os clientes marcados">
            <form id="lote" action={editarEmLote.bind(null, voltar)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
                <Selecao rotulo="Definir regime" name="lote_regime" vazio="— manter —" opcoes={[...Object.entries(REGIMES), ["_limpar", "(limpar regime)"]]} />
                <Selecao rotulo="Tipo de cliente" name="lote_tipo" vazio="— manter —" opcoes={[["Fixo", "Fixo"], ["Eventual", "Eventual"], ["_limpar", "(limpar)"]]} />
                <Selecao rotulo="Adicionar particularidade" name="lote_particularidade" vazio="— nenhuma —" opcoes={(parts ?? []).map((x) => [x.id, x.nome] as [string, string])} />
                <Selecao rotulo="Remover particularidade" name="lote_remover_particularidade" vazio="— nenhuma —" opcoes={(parts ?? []).map((x) => [x.id, x.nome] as [string, string])} />
                <Selecao rotulo="Mudar status" name="lote_status" vazio="— manter —" opcoes={STATUS_CLIENTE} />
                <Selecao rotulo="Vincular obrigação" name="lote_obrigacao" vazio="— nenhuma —" opcoes={(obrigacoesDepto ?? []).map((o) => [o.id, o.nome] as [string, string])} />
                <Selecao rotulo="Responsável do departamento…" name="lote_resp_depto" vazio="— nenhum —" opcoes={dep.lista.map((d) => [d.id, d.nome] as [string, string])} defaultValue={dep.id ?? ""} />
                <Selecao rotulo="…passa a ser" name="lote_resp_usuario" vazio="— escolha —" opcoes={[["_sem", "— sem responsável —"], ...(usuarios ?? []).map((u) => [u.id, u.nome] as [string, string])]} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <Marcador rotulo="Aplicar as regras das obrigações ao novo perfil (vincula as que passam a valer e pausa as que deixam de valer)" name="lote_regras" defaultChecked />
                <Botao>Aplicar aos marcados</Botao>
              </div>
            </form>
          </Cartao>
        </div>
      )}

      {clientes?.length ? (
        <Tabela
          cabecalhos={[
            eu.admin ? <MarcarTodos key="t" name="ids" form="lote" /> : "",
            "Cliente",
            "Documento",
            "Regime / perfil",
            dep.nome ? `Obrigações (${dep.nome})` : "Obrigações",
            dep.nome ? `Responsável (${dep.nome})` : "Tipo",
            "Status",
          ]}
        >
          {clientes.map((c) => {
            const perfil = (c.cliente_particularidades ?? [])
              .map((x) => um(x.particularidades)?.nome)
              .filter(Boolean);
            const obr = (c.cliente_obrigacoes ?? []).filter(
              (x) => x.ativa && (dep.todos || idsObrDepto.has(x.obrigacao_id)),
            ).length;
            const resp = dep.id
              ? um(
                  (c.cliente_responsaveis ?? []).find((r) => r.departamento_id === dep.id)?.usuarios,
                )?.nome
              : null;
            return (
              <tr key={c.id} className="hover:bg-slate-50">
                <Celula>
                  {eu.admin && (
                    <input type="checkbox" name="ids" value={c.id} form="lote" className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
                  )}
                </Celula>
                <Celula>
                  <Link href={`/clientes/${c.id}`} className="font-medium text-indigo-700 hover:underline">
                    {c.apelido || c.razao_social}
                  </Link>
                  {c.codigo_sistema && <span className="ml-2 text-xs text-slate-400">#{c.codigo_sistema}</span>}
                </Celula>
                <Celula className="font-mono text-xs">{documento(c.tipo_inscricao, c.inscricao)}</Celula>
                <Celula>
                  {c.regime_tributario ? REGIMES[c.regime_tributario] : <span className="text-amber-600">definir</span>}
                  {perfil.length > 0 && <span className="block text-xs text-slate-400">{perfil.join(", ")}</span>}
                </Celula>
                <Celula className={obr ? "tabular-nums" : "text-amber-600"}>{obr || "nenhuma"}</Celula>
                <Celula>{dep.id ? resp ?? <span className="text-slate-400">—</span> : c.tipo_cliente ?? "—"}</Celula>
                <Celula>
                  <Selo classe={c.status === "ativo" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : undefined}>
                    {STATUS_CLIENTE[c.status] ?? c.status}
                  </Selo>
                </Celula>
              </tr>
            );
          })}
        </Tabela>
      ) : (
        <Vazio>Nenhum cliente encontrado.</Vazio>
      )}
    </>
  );
}
