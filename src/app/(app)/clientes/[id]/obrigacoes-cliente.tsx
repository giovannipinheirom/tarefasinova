import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Botao, Cartao, Selo } from "@/components/ui";
import { FREQUENCIAS } from "@/lib/dominio";
import { um } from "@/lib/formato";
import { departamentoAtivo } from "@/lib/departamento";
import { salvarObrigacoesCliente, vincularSugeridas } from "../actions";

function vencimento(o: { dia_vencimento: number; tipo_dia: string; meses_apos_competencia: number }) {
  const dia = o.tipo_dia === "util" ? `${o.dia_vencimento}º dia útil` : `dia ${o.dia_vencimento}`;
  return o.meses_apos_competencia === 0 ? `${dia} do mês` : o.meses_apos_competencia === 1 ? `${dia} do mês seguinte` : `${dia} (+${o.meses_apos_competencia} meses)`;
}

/** Matriz de obrigações do cliente, agrupada por departamento e filtrada pelo departamento ativo. */
export async function ObrigacoesCliente({ clienteId, podeEditar }: { clienteId: string; podeEditar: boolean }) {
  const dep = await departamentoAtivo();
  const supabase = await createClient();
  const [{ data: obrigacoes }, { data: vinculos }, { data: sugeridas }, { data: usuarios }] = await Promise.all([
    (() => {
      const q = supabase
        .from("obrigacoes")
        .select("id, nome, frequencia, dia_vencimento, tipo_dia, meses_apos_competencia, departamento_id, departamentos(nome)")
        .eq("ativa", true)
        .order("nome");
      return dep.todos ? q : q.in("departamento_id", dep.ids.length ? dep.ids : ["00000000-0000-0000-0000-000000000000"]);
    })(),
    supabase
      .from("cliente_obrigacoes")
      .select("obrigacao_id, ativa, responsavel_exclusivo_id, observacao")
      .eq("cliente_id", clienteId),
    supabase.rpc("obrigacoes_sugeridas", { p_cliente: clienteId }),
    supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome"),
  ]);

  const vinc = new Map((vinculos ?? []).map((v) => [v.obrigacao_id, v]));
  const sug = new Set(((sugeridas ?? []) as string[]).map(String));
  const grupos = new Map<string, NonNullable<typeof obrigacoes>>();
  for (const o of obrigacoes ?? []) {
    const nome = um(o.departamentos)?.nome ?? "Sem departamento";
    grupos.set(nome, [...(grupos.get(nome) ?? []), o]);
  }
  const sugeridasFaltando = [...sug].filter((id) => !vinc.has(id) && (obrigacoes ?? []).some((o) => o.id === id));
  const ativas = (obrigacoes ?? []).filter((o) => vinc.get(o.id)?.ativa).length;

  return (
    <Cartao
      titulo={`Obrigações e tarefas${dep.nome ? ` — ${dep.nome}` : ""} (${ativas} ativa${ativas === 1 ? "" : "s"})`}
      acoes={
        podeEditar && sugeridasFaltando.length > 0 ? (
          <form action={vincularSugeridas.bind(null, clienteId, sugeridasFaltando)}>
            <button className="text-xs font-medium text-indigo-700 hover:underline">
              Vincular {sugeridasFaltando.length} sugerida(s) pelo perfil
            </button>
          </form>
        ) : undefined
      }
    >
      {!obrigacoes?.length ? (
        <p className="text-sm text-slate-500">
          Nenhuma obrigação cadastrada {dep.nome ? `no ${dep.nome}` : ""}.{" "}
          <Link href="/obrigacoes/nova" className="text-indigo-700 hover:underline">Cadastrar obrigação</Link>
        </p>
      ) : (
        <form action={salvarObrigacoesCliente.bind(null, clienteId)} className="space-y-5">
          <p className="text-xs text-slate-500">
            Marque o que este cliente tem. <Selo classe="bg-indigo-50 text-indigo-700 ring-indigo-200">sugerida</Selo> = indicada
            pelo regime e pelas particularidades do perfil. As tarefas são geradas todo mês para as marcadas.
          </p>
          <fieldset disabled={!podeEditar} className="space-y-5">
            {[...grupos.entries()].map(([depto, lista]) => (
              <div key={depto}>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{depto}</p>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {lista.map((o) => {
                    const v = vinc.get(o.id);
                    return (
                      <li key={o.id} className={`grid gap-2 p-2.5 sm:grid-cols-[1fr_170px] ${v?.ativa ? "bg-white" : "bg-slate-50/60"}`}>
                        <input type="hidden" name="obr" value={o.id} />
                        <label className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            name={`on_${o.id}`}
                            defaultChecked={!!v?.ativa}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                          />
                          <span className="min-w-0">
                            <span className="text-sm font-medium text-slate-800">{o.nome}</span>
                            {sug.has(o.id) && <Selo classe="ml-1.5 bg-indigo-50 text-indigo-700 ring-indigo-200">sugerida</Selo>}
                            <span className="block text-xs text-slate-400">
                              {FREQUENCIAS[o.frequencia]} · vence {vencimento(o)}
                            </span>
                            <input
                              name={`obs_${o.id}`}
                              defaultValue={v?.observacao ?? ""}
                              placeholder="Observação (ex.: cliente envia extrato até dia 5)"
                              className="mt-1.5 w-full rounded-md border border-slate-200 px-2 py-1 text-xs"
                            />
                          </span>
                        </label>
                        <select
                          name={`resp_${o.id}`}
                          defaultValue={v?.responsavel_exclusivo_id ?? ""}
                          className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
                          title="Responsável exclusivo (vazio = responsável do departamento)"
                        >
                          <option value="">Resp. do departamento</option>
                          {(usuarios ?? []).map((u) => (
                            <option key={u.id} value={u.id}>{u.nome}</option>
                          ))}
                        </select>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </fieldset>
          {podeEditar && (
            <div className="flex justify-end">
              <Botao>Salvar obrigações</Botao>
            </div>
          )}
        </form>
      )}
    </Cartao>
  );
}
