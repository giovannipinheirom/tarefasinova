import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Celula, LinkBotao, Selo, Tabela, Vazio } from "@/components/ui";
import { FREQUENCIAS, REGIMES } from "@/lib/dominio";
import { um } from "@/lib/formato";
import { departamentoAtivo, idsDepartamento } from "@/lib/departamento";
import { aplicarRegras } from "./actions";

export const metadata = { title: "Obrigações" };

function regraVencimento(o: { dia_vencimento: number; tipo_dia: string; meses_apos_competencia: number; ajuste_dia_nao_util: string }) {
  const dia = o.tipo_dia === "util" ? `${o.dia_vencimento}º dia útil` : `dia ${o.dia_vencimento}`;
  const mes = o.meses_apos_competencia === 0 ? "do mês" : o.meses_apos_competencia === 1 ? "do mês seguinte" : `+${o.meses_apos_competencia} meses`;
  return `${dia} ${mes} (${o.ajuste_dia_nao_util === "antecipar" ? "antecipa" : "posterga"})`;
}

export default async function ObrigacoesPage({ searchParams }: PageProps<"/obrigacoes">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const dep = await departamentoAtivo();
  const supabase = await createClient();
  const filtroDepto = idsDepartamento(dep);
  let consulta = supabase
    .from("obrigacoes")
    .select(
      "id, nome, sigla, frequencia, dia_vencimento, tipo_dia, meses_apos_competencia, ajuste_dia_nao_util, regimes, ativa, departamentos(nome), cliente_obrigacoes(count)",
    )
    .order("ativa", { ascending: false })
    .order("nome");
  if (filtroDepto) consulta = consulta.in("departamento_id", filtroDepto);
  const { data: obrigacoes } = await consulta;

  return (
    <>
      <Cabecalho
        titulo={dep.nome ? `Obrigações — ${dep.nome}` : "Obrigações"}
        subtitulo="Modelos que geram as tarefas de cada cliente todo mês"
        acoes={
          eu.admin && (
            <>
              <form action={aplicarRegras}>
                <Botao variante="secundario" title="Vincula obrigações aos clientes conforme regime e particularidades">
                  Aplicar regras aos clientes
                </Botao>
              </form>
              <LinkBotao href="/obrigacoes/conferencia" variante="secundario">Conferir regras</LinkBotao>
              <LinkBotao href="/obrigacoes/nova">Nova obrigação</LinkBotao>
            </>
          )
        }
      />
      <Aviso erro={sp.erro} ok={sp.ok} />
      {obrigacoes?.length ? (
        <Tabela cabecalhos={["Obrigação", "Departamento", "Frequência", "Vencimento", "Regimes", "Clientes"]}>
          {obrigacoes.map((o) => (
            <tr key={o.id} className={`hover:bg-slate-50 ${o.ativa ? "" : "opacity-50"}`}>
              <Celula>
                <Link href={`/obrigacoes/${o.id}`} className="font-medium text-indigo-700 hover:underline">{o.nome}</Link>
                {!o.ativa && <Selo classe="ml-2 bg-zinc-100 text-zinc-500 ring-zinc-200">inativa</Selo>}
              </Celula>
              <Celula>{um(o.departamentos)?.nome}</Celula>
              <Celula>{FREQUENCIAS[o.frequencia]}</Celula>
              <Celula className="text-slate-500">{regraVencimento(o)}</Celula>
              <Celula className="text-xs text-slate-500">
                {o.regimes?.length ? o.regimes.map((r: string) => REGIMES[r] ?? r).join(", ") : "—"}
              </Celula>
              <Celula>{um(o.cliente_obrigacoes)?.count ?? 0}</Celula>
            </tr>
          ))}
        </Tabela>
      ) : (
        <Vazio>Nenhuma obrigação cadastrada. Rode o arquivo supabase/seed.sql ou crie uma nova.</Vazio>
      )}
    </>
  );
}
