import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Campo, Cartao, Celula, Tabela, Vazio } from "@/components/ui";
import { GraficoPerformance, type PontoMensal } from "@/components/grafico-performance";
import { hojeISO, somarDias } from "@/lib/formato";
import { departamentoAtivo } from "@/lib/departamento";

export const metadata = { title: "Relatórios" };

const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

type Linha = {
  nome: string;
  no_prazo: number;
  com_atraso: number;
  abertas: number;
  atrasadas: number;
  dispensadas: number;
};

function pct(a: number, b: number) {
  return b ? Math.round((a / b) * 100) : null;
}

function BarraPercentual({ valor }: { valor: number | null }) {
  if (valor == null) return <span className="text-slate-400">—</span>;
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-[#2a78d6]" style={{ width: `${valor}%` }} />
      </div>
      <span className="tabular-nums text-slate-700">{valor}%</span>
    </div>
  );
}

function TabelaDesempenho({ titulo, linhas }: { titulo: string; linhas: Linha[] }) {
  return (
    <Cartao titulo={titulo}>
      {linhas.length ? (
        <Tabela cabecalhos={["", "Concluídas no prazo", "Com atraso", "% no prazo", "Abertas", "Atrasadas agora", "Dispensadas"]}>
          {linhas.map((l) => (
            <tr key={l.nome}>
              <Celula className="font-medium">{l.nome}</Celula>
              <Celula className="tabular-nums">{l.no_prazo}</Celula>
              <Celula className="tabular-nums">{l.com_atraso}</Celula>
              <Celula>
                <BarraPercentual valor={pct(l.no_prazo, l.no_prazo + l.com_atraso)} />
              </Celula>
              <Celula className="tabular-nums">{l.abertas}</Celula>
              <Celula className={`tabular-nums ${l.atrasadas ? "font-semibold text-red-700" : ""}`}>{l.atrasadas}</Celula>
              <Celula className="tabular-nums text-slate-500">{l.dispensadas}</Celula>
            </tr>
          ))}
        </Tabela>
      ) : (
        <Vazio>Sem tarefas com vencimento no período.</Vazio>
      )}
    </Cartao>
  );
}

export default async function RelatoriosPage({ searchParams }: PageProps<"/relatorios">) {
  const sp = await searchParams;
  await exigirUsuario();
  const hoje = hojeISO();
  const inicioPadrao = `${hoje.slice(0, 7)}-01`;
  const ok = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const inicio = ok(sp.inicio) ? (sp.inicio as string) : inicioPadrao;
  const fim = ok(sp.fim) ? (sp.fim as string) : somarDias(`${somarDias(inicioPadrao, 32).slice(0, 7)}-01`, -1);

  const dep = await departamentoAtivo();
  const supabase = await createClient();
  const [usuarios, deptos, mensal, horasPessoa, horasCliente] = await Promise.all([
    supabase.rpc("relatorio_produtividade", { p_inicio: inicio, p_fim: fim, p_departamento: dep.id }),
    supabase.rpc("relatorio_departamentos", { p_inicio: inicio, p_fim: fim }),
    supabase.rpc("performance_mensal", { p_meses: 6, p_departamento: dep.id }),
    supabase.rpc("relatorio_horas", { p_inicio: inicio, p_fim: fim }),
    supabase.rpc("relatorio_horas_clientes", { p_inicio: inicio, p_fim: fim }),
  ]);
  const hh = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
  // meses no período, para converter honorário mensal em valor do período
  const meses = Math.max(1, Math.round((Date.parse(fim) - Date.parse(inicio)) / (30.4 * 864e5)));
  const erro = usuarios.error?.message ?? deptos.error?.message ?? mensal.error?.message;

  const linhasDeptos: Linha[] = (deptos.data ?? []).filter((d: Linha & { departamento_id: string }) => dep.todos || dep.ids.includes(d.departamento_id));
  const tot = linhasDeptos.reduce(
    (a, l) => ({
      no_prazo: a.no_prazo + Number(l.no_prazo),
      com_atraso: a.com_atraso + Number(l.com_atraso),
      atrasadas: a.atrasadas + Number(l.atrasadas),
      abertas: a.abertas + Number(l.abertas),
    }),
    { no_prazo: 0, com_atraso: 0, atrasadas: 0, abertas: 0 },
  );
  const pontos: PontoMensal[] = (mensal.data ?? []).map(
    (m: { mes: string; no_prazo: number; com_atraso: number; pendentes: number }) => ({
      mes: `${MES_CURTO[Number(m.mes.slice(5, 7)) - 1]}/${m.mes.slice(2, 4)}`,
      no_prazo: Number(m.no_prazo),
      com_atraso: Number(m.com_atraso),
      pendentes: Number(m.pendentes),
    }),
  );
  const taxa = pct(tot.no_prazo, tot.no_prazo + tot.com_atraso);

  return (
    <>
      <Cabecalho titulo={dep.nome ? `Relatórios — ${dep.nome}` : "Relatórios"} subtitulo="Desempenho pelo vencimento das tarefas que você pode acessar" />
      <Aviso erro={erro} />

      <form className="mb-6 flex flex-wrap items-end gap-3">
        <Campo rotulo="Vencimento de" name="inicio" type="date" defaultValue={inicio} />
        <Campo rotulo="até" name="fim" type="date" defaultValue={fim} />
        <Botao variante="secundario">Aplicar</Botao>
      </form>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { r: "Concluídas no prazo", v: tot.no_prazo },
          { r: "Concluídas com atraso", v: tot.com_atraso },
          { r: "% no prazo", v: taxa == null ? "—" : `${taxa}%` },
          { r: "Abertas e atrasadas", v: tot.atrasadas, alerta: tot.atrasadas > 0 },
        ].map((c) => (
          <div key={c.r} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">{c.r}</p>
            <p className={`mt-1 text-3xl font-semibold tabular-nums ${c.alerta ? "text-red-700" : "text-slate-900"}`}>{c.v}</p>
          </div>
        ))}
      </div>

      <div className="space-y-6">
        <Cartao titulo="Performance mensal — últimos 6 meses (por mês de vencimento)">
          <GraficoPerformance dados={pontos} />
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-xs text-slate-500">Ver em tabela</summary>
            <table className="mt-2 w-full text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1">Mês</th>
                  <th>No prazo</th>
                  <th>Com atraso</th>
                  <th>Pendentes</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {pontos.map((p) => (
                  <tr key={p.mes} className="border-t border-slate-100">
                    <td className="py-1">{p.mes}</td>
                    <td>{p.no_prazo}</td>
                    <td>{p.com_atraso}</td>
                    <td>{p.pendentes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Cartao>

        <TabelaDesempenho titulo="Por pessoa" linhas={(usuarios.data ?? []) as Linha[]} />
        <TabelaDesempenho titulo="Por departamento" linhas={linhasDeptos} />

        <div className="grid gap-6 lg:grid-cols-2">
          <Cartao titulo="Horas lançadas por pessoa (pela data do lançamento)">
            {(horasPessoa.data ?? []).length ? (
              <Tabela cabecalhos={["Pessoa", "Horas", "Lançamentos"]}>
                {(horasPessoa.data as { usuario_id: string; nome: string; minutos: number; apontamentos: number }[]).map((h) => (
                  <tr key={h.usuario_id}>
                    <Celula className="font-medium">{h.nome}</Celula>
                    <Celula className="tabular-nums">{hh(Number(h.minutos))}</Celula>
                    <Celula className="tabular-nums text-slate-500">{h.apontamentos}</Celula>
                  </tr>
                ))}
              </Tabela>
            ) : (
              <Vazio>Nenhuma hora lançada no período.</Vazio>
            )}
          </Cartao>
          <Cartao titulo="Clientes que mais consomem horas">
            {(horasCliente.data ?? []).length ? (
              <Tabela cabecalhos={["Cliente", "Horas", "Honorário no período", "R$ por hora"]}>
                {(horasCliente.data as { cliente_id: string; nome: string; honorario: number | null; minutos: number }[]).map((c) => {
                  const valor = c.honorario != null ? Number(c.honorario) * meses : null;
                  const porHora = valor != null && Number(c.minutos) > 0 ? valor / (Number(c.minutos) / 60) : null;
                  return (
                    <tr key={c.cliente_id}>
                      <Celula className="font-medium">{c.nome}</Celula>
                      <Celula className="tabular-nums">{hh(Number(c.minutos))}</Celula>
                      <Celula className="tabular-nums">{valor != null ? valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}</Celula>
                      <Celula className="tabular-nums">
                        {porHora != null ? porHora.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}
                      </Celula>
                    </tr>
                  );
                })}
              </Tabela>
            ) : (
              <Vazio>Nenhuma hora lançada para clientes no período.</Vazio>
            )}
          </Cartao>
        </div>
      </div>
    </>
  );
}
