import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { departamentoAtivo } from "@/lib/departamento";
import { corDepartamento } from "@/lib/cores";
import { Aviso, Cabecalho, LinkBotao, Vazio } from "@/components/ui";
import { FREQUENCIAS } from "@/lib/dominio";
import { competencia, data, dataHora } from "@/lib/formato";
import { desmarcarConferida, salvarRegraConferencia } from "../actions";

export const metadata = { title: "Conferência das obrigações" };

type Linha = {
  id: string;
  nome: string;
  departamento_id: string;
  departamento: string;
  frequencia: string;
  meses_competencia: number[];
  dia_vencimento: number;
  tipo_dia: string;
  meses_apos_competencia: number;
  ajuste_dia_nao_util: string;
  dias_meta_antes: number;
  dias_acao_antes: number;
  gera_multa: boolean;
  conferida_em: string | null;
  conferida_por: string | null;
  exemplo_competencia: string;
  exemplo_vencimento: string | null;
  checklist: number;
  clientes: number;
};

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSemana = (iso: string) => DIAS_SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];

const campo = "w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm";

export default async function ConferenciaPage({ searchParams }: PageProps<"/obrigacoes/conferencia">) {
  const sp = await searchParams;
  await exigirAdmin();
  const dep = await departamentoAtivo();
  const filtro = typeof sp.f === "string" ? sp.f : "pendentes";
  const supabase = await createClient();
  const { data: linhas, error } = await supabase.rpc("obrigacoes_conferencia");
  const todas = ((linhas ?? []) as Linha[]).filter((o) => dep.todos || dep.ids.includes(o.departamento_id));
  const lista = todas.filter((o) => (filtro === "pendentes" ? !o.conferida_em : filtro === "conferidas" ? !!o.conferida_em : true));
  const conferidas = todas.filter((o) => o.conferida_em).length;
  const voltar = `/obrigacoes/conferencia?f=${filtro}`;
  const pct = todas.length ? Math.round((conferidas / todas.length) * 100) : 0;

  return (
    <>
      <Cabecalho
        titulo="Conferência das obrigações"
        subtitulo="Confira a regra de vencimento de cada obrigação (deduzida do G-Click) e marque como conferida."
        acoes={<LinkBotao href="/obrigacoes" variante="secundario">Voltar</LinkBotao>}
      />
      <Aviso erro={sp.erro ?? error?.message} ok={sp.ok} />

      <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <span className="font-medium text-slate-700">
            {conferidas} de {todas.length} conferidas{dep.nome ? ` no ${dep.nome}` : ""}
          </span>
          <span className="font-semibold tabular-nums text-slate-900">{pct}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-3 flex gap-1.5">
          {[
            ["pendentes", `A conferir (${todas.length - conferidas})`],
            ["conferidas", `Conferidas (${conferidas})`],
            ["todas", "Todas"],
          ].map(([k, r]) => (
            <Link
              key={k}
              href={`/obrigacoes/conferencia?f=${k}`}
              className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${
                filtro === k ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {r}
            </Link>
          ))}
        </div>
      </div>

      {!lista.length ? (
        <Vazio>{filtro === "pendentes" ? "Tudo conferido. 🎉" : "Nenhuma obrigação neste filtro."}</Vazio>
      ) : (
        <ul className="space-y-3">
          {lista.map((o) => {
            const cor = corDepartamento(o.departamento);
            const salvar = salvarRegraConferencia.bind(null, o.id, voltar);
            return (
              <li key={o.id} id={`o-${o.id}`} className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <form action={salvar}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${cor.selo}`}>{o.departamento}</span>
                        <Link href={`/obrigacoes/${o.id}`} className="font-semibold text-slate-900 hover:text-indigo-700">
                          {o.nome}
                        </Link>
                        {o.conferida_em && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            ✓ conferida por {o.conferida_por ?? "—"} em {dataHora(o.conferida_em)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {FREQUENCIAS[o.frequencia]}
                        {o.meses_competencia?.length ? ` (meses ${o.meses_competencia.join(", ")})` : ""} · {o.clientes} empresa(s) ·{" "}
                        {o.checklist ? `checklist com ${o.checklist} passo(s)` : <span className="text-amber-600">sem checklist</span>}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-3 py-2 text-right">
                      <p className="text-[11px] text-slate-500">Exemplo: competência {competencia(o.exemplo_competencia)}</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {o.exemplo_vencimento ? `vence ${data(o.exemplo_vencimento)} (${diaSemana(o.exemplo_vencimento)})` : "—"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7 lg:items-end">
                    <label className="text-xs text-slate-600">
                      Dia
                      <input name="dia_vencimento" type="number" min={1} max={31} defaultValue={o.dia_vencimento} className={campo} />
                    </label>
                    <label className="text-xs text-slate-600">
                      Contagem
                      <select name="tipo_dia" defaultValue={o.tipo_dia} className={campo}>
                        <option value="corrido">Dia do mês</option>
                        <option value="util">Dia útil</option>
                      </select>
                    </label>
                    <label className="text-xs text-slate-600">
                      Meses após a comp.
                      <input name="meses_apos_competencia" type="number" min={-2} max={15} defaultValue={o.meses_apos_competencia} className={campo} />
                    </label>
                    <label className="text-xs text-slate-600">
                      Dia não útil
                      <select name="ajuste_dia_nao_util" defaultValue={o.ajuste_dia_nao_util} className={campo}>
                        <option value="antecipar">Antecipar</option>
                        <option value="postergar">Postergar</option>
                      </select>
                    </label>
                    <label className="text-xs text-slate-600">
                      Meta (dias úteis antes)
                      <input name="dias_meta_antes" type="number" min={0} defaultValue={o.dias_meta_antes} className={campo} />
                    </label>
                    <label className="text-xs text-slate-600">
                      Aparece (dias antes)
                      <input name="dias_acao_antes" type="number" min={0} defaultValue={o.dias_acao_antes} className={campo} />
                    </label>
                    <label className="flex items-center gap-2 pb-1.5 text-xs text-slate-600">
                      <input type="checkbox" name="gera_multa" defaultChecked={o.gera_multa} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
                      Gera multa
                    </label>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                    <button name="_conferir" value="0" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                      Só salvar
                    </button>
                    <button name="_conferir" value="1" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">
                      ✓ Salvar e marcar conferida
                    </button>
                  </div>
                </form>
                {o.conferida_em && (
                  <form action={desmarcarConferida.bind(null, o.id, voltar)} className="mt-1 text-right">
                    <button className="text-xs text-slate-400 hover:underline">desmarcar conferida</button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
