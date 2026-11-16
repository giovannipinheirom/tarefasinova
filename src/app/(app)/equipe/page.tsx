import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { corDepartamento } from "@/lib/cores";
import { dataHora } from "@/lib/formato";
import { Aviso, Botao, Cabecalho, Campo, Cartao, Marcador, Selecao } from "@/components/ui";
import { alternarDepartamento, criarAcesso, criarCargo, criarDepartamento, definirSupervisor, liberarUsuario } from "./actions";

export const metadata = { title: "Equipe" };

export type MembroEquipe = {
  id: string;
  nome: string;
  email: string;
  admin: boolean;
  ativo: boolean;
  cargo: string | null;
  ultimo_login: string | null;
  receber_resumo: boolean;
  departamentos: string[];
  departamento_ids: string[];
  supervisiona: string[];
  empresas: number;
  abertas: number;
  atrasadas: number;
  hoje: number;
  semana: number;
  pendencias: number;
  feitas_mes: number;
};

const iniciais = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

/** Barra empilhada: atrasadas / hoje / 7 dias / restante. */
function BarraCarga({ m, max }: { m: MembroEquipe; max: number }) {
  const resto = Math.max(0, m.abertas - m.atrasadas - m.hoje - m.semana);
  const larg = (n: number) => `${max ? (n / max) * 100 : 0}%`;
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100" title={`${m.abertas} em aberto`}>
      <div className="bg-red-500" style={{ width: larg(m.atrasadas) }} />
      <div className="bg-amber-400" style={{ width: larg(m.hoje) }} />
      <div className="bg-indigo-500" style={{ width: larg(m.semana) }} />
      <div className="bg-slate-300" style={{ width: larg(resto) }} />
    </div>
  );
}

export default async function EquipePage({ searchParams }: PageProps<"/equipe">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const filtroDepto = typeof sp.d === "string" ? sp.d : "";
  const supabase = await createClient();
  const [{ data: equipe, error }, { data: deptos }, { data: cargos }, { count: semResp }] = await Promise.all([
    supabase.rpc("gestao_equipe"),
    supabase
      .from("departamentos")
      .select("id, nome, ativo, supervisor_id, usuario_departamentos(count)")
      .order("nome"),
    supabase.from("cargos").select("id, nome, inicio_expediente, fim_expediente").order("nome"),
    supabase.from("tarefas").select("id", { count: "exact", head: true }).eq("estado", "aberta").is("responsavel_id", null),
  ]);
  const todos = ((equipe ?? []) as MembroEquipe[]).map((m) => ({
    ...m,
    empresas: +m.empresas,
    abertas: +m.abertas,
    atrasadas: +m.atrasadas,
    hoje: +m.hoje,
    semana: +m.semana,
    pendencias: +m.pendencias,
    feitas_mes: +m.feitas_mes,
  }));
  const aguardando = todos.filter((m) => !m.ativo);
  const ativos = todos.filter((m) => m.ativo && (!filtroDepto || m.departamento_ids.includes(filtroDepto)));
  const max = Math.max(1, ...ativos.map((m) => m.abertas));
  const opcoesUsuarios: [string, string][] = todos.filter((u) => u.ativo).map((u) => [u.id, u.nome]);
  const deptosAtivos = (deptos ?? []).filter((d) => d.ativo);
  const semDepto = todos.filter((m) => m.ativo && !m.departamentos.length).length;
  const semSupervisor = deptosAtivos.filter((d) => !d.supervisor_id).length;

  const totais = {
    pessoas: todos.filter((m) => m.ativo).length,
    abertas: todos.reduce((s, m) => s + m.abertas, 0),
    atrasadas: todos.reduce((s, m) => s + m.atrasadas, 0),
    feitas: todos.reduce((s, m) => s + m.feitas_mes, 0),
  };

  return (
    <>
      <Cabecalho titulo="Equipe" subtitulo="Pessoas, departamentos e a carga de tarefas de cada um" />
      <Aviso erro={sp.erro ?? error?.message} ok={sp.ok} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ["Pessoas ativas", totais.pessoas, "text-slate-900"],
          ["Tarefas com responsável", totais.abertas, "text-indigo-700"],
          ["Atrasadas", totais.atrasadas, "text-red-600"],
          ["Feitas no mês", totais.feitas, "text-emerald-700"],
          ["Sem responsável", semResp ?? 0, "text-amber-700"],
        ].map(([r, n, cor]) => (
          <div key={r as string} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">{r}</p>
            <p className={`mt-1 text-2xl font-semibold tabular-nums ${cor}`}>{n}</p>
          </div>
        ))}
      </div>

      {eu.admin && (semDepto > 0 || semSupervisor > 0 || (semResp ?? 0) > 0) && (
        <div className="mb-6 space-y-1 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          {semDepto > 0 && <p>• {semDepto} pessoa(s) sem departamento — elas não veem tarefas. Abra o perfil e marque os departamentos.</p>}
          {semSupervisor > 0 && <p>• {semSupervisor} departamento(s) sem supervisor — defina abaixo para receber os alertas de ritmo.</p>}
          {(semResp ?? 0) > 0 && (
            <p>
              • {semResp} tarefa(s) em aberto sem responsável —{" "}
              <Link href="/carteiras" className="font-medium underline">
                distribua as carteiras
              </Link>
              .
            </p>
          )}
        </div>
      )}

      {eu.admin && aguardando.length > 0 && (
        <Cartao titulo={`Aguardando liberação (${aguardando.length})`}>
          <ul className="divide-y divide-slate-100">
            {aguardando.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  <b className="font-medium">{m.nome}</b> <span className="text-slate-500">{m.email}</span>
                </span>
                <form action={liberarUsuario.bind(null, m.id)}>
                  <Botao>Liberar acesso</Botao>
                </form>
              </li>
            ))}
          </ul>
        </Cartao>
      )}

      <div className="mt-6 mb-3 flex flex-wrap items-center gap-1.5">
        <Link
          href="/equipe"
          className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${!filtroDepto ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"}`}
        >
          Todos
        </Link>
        {deptosAtivos.map((d) => (
          <Link
            key={d.id}
            href={`/equipe?d=${d.id}`}
            className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${filtroDepto === d.id ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"}`}
          >
            {d.nome}
          </Link>
        ))}
        <span className="ml-auto flex items-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-red-500" />atrasadas</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-400" />hoje</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-indigo-500" />7 dias</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-slate-300" />depois</span>
        </span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Pessoa</th>
              <th className="px-4 py-2 font-medium">Departamentos</th>
              <th className="px-4 py-2 text-right font-medium">Empresas</th>
              <th className="w-[28%] px-4 py-2 font-medium">Carga</th>
              <th className="px-4 py-2 text-right font-medium">Feitas no mês</th>
              <th className="px-4 py-2 font-medium">Último acesso</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {ativos.map((m) => (
              <tr key={m.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
                      {iniciais(m.nome)}
                    </span>
                    <div className="min-w-0">
                      {eu.admin || eu.id === m.id ? (
                        <Link href={`/equipe/${m.id}`} className="font-medium text-slate-900 hover:text-indigo-700">
                          {m.nome}
                        </Link>
                      ) : (
                        <span className="font-medium text-slate-900">{m.nome}</span>
                      )}
                      <p className="truncate text-xs text-slate-500">
                        {m.cargo ?? m.email}
                        {m.admin && <span className="ml-1.5 rounded bg-indigo-50 px-1 text-[10px] font-medium text-indigo-700">admin</span>}
                        {m.supervisiona.length > 0 && (
                          <span className="ml-1.5 rounded bg-emerald-50 px-1 text-[10px] font-medium text-emerald-700">
                            supervisor: {m.supervisiona.join(", ")}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {m.departamentos.length ? (
                      m.departamentos.map((d) => (
                        <span key={d} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${corDepartamento(d).selo}`}>
                          {d}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-amber-600">nenhum</span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-700">{m.empresas || "—"}</td>
                <td className="px-4 py-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-slate-700">{m.abertas} em aberto</span>
                    <span className="text-slate-500">
                      {m.atrasadas > 0 && <b className="font-medium text-red-600">{m.atrasadas} atras.</b>}
                      {m.pendencias > 0 && <span className="ml-2 text-amber-700">{m.pendencias} aguard.</span>}
                    </span>
                  </div>
                  <BarraCarga m={m} max={max} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{m.feitas_mes || "—"}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{m.ultimo_login ? dataHora(m.ultimo_login) : "nunca"}</td>
              </tr>
            ))}
            {!ativos.length && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  Ninguém neste departamento.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {eu.admin && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Cartao titulo="Departamentos e supervisores">
            <ul className="mb-4 divide-y divide-slate-100 text-sm">
              {(deptos ?? []).map((d) => {
                const membros = (d.usuario_departamentos as unknown as { count: number }[])?.[0]?.count ?? 0;
                return (
                  <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${corDepartamento(d.nome).ponto}`} />
                    <span className={`min-w-32 flex-1 ${d.ativo ? "" : "text-slate-400 line-through"}`}>
                      {d.nome} <span className="text-xs text-slate-400">· {membros} pessoa(s)</span>
                    </span>
                    {d.ativo && (
                      <form action={definirSupervisor.bind(null, d.id)} className="flex items-center gap-1">
                        <select
                          name="supervisor_id"
                          defaultValue={d.supervisor_id ?? ""}
                          className={`rounded-md border px-2 py-1 text-xs ${d.supervisor_id ? "border-slate-300" : "border-amber-300 bg-amber-50"}`}
                        >
                          <option value="">sem supervisor</option>
                          {opcoesUsuarios.map(([id, nome]) => (
                            <option key={id} value={id}>
                              {nome}
                            </option>
                          ))}
                        </select>
                        <button className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">ok</button>
                      </form>
                    )}
                    <form action={alternarDepartamento.bind(null, d.id, !d.ativo)}>
                      <button className="text-xs text-slate-400 hover:underline">{d.ativo ? "desativar" : "reativar"}</button>
                    </form>
                  </li>
                );
              })}
            </ul>
            <form action={criarDepartamento} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Campo rotulo="Novo departamento" name="nome" placeholder="Ex.: Fiscal" required />
              <Selecao rotulo="Supervisor" name="supervisor_id" opcoes={opcoesUsuarios} vazio="—" />
              <Botao>Adicionar</Botao>
            </form>
          </Cartao>

          <div className="space-y-6">
            <Cartao titulo="Criar acesso">
              <form action={criarAcesso} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo rotulo="Nome" name="nome" required />
                  <Campo rotulo="E-mail (login)" name="email" type="email" required autoComplete="off" />
                  <Campo rotulo="Senha provisória" name="senha" type="text" minLength={6} required autoComplete="new-password" dica="Mínimo 6 caracteres. A pessoa troca no 1º acesso." />
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {deptosAtivos.map((d) => (
                    <Marcador key={d.id} rotulo={d.nome} name="departamentos" value={d.id} />
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Marcador rotulo="Administrador" name="admin" />
                  <Botao>Criar acesso</Botao>
                </div>
              </form>
            </Cartao>

            <Cartao titulo="Cargos">
              <ul className="mb-4 divide-y divide-slate-100 text-sm">
                {(cargos ?? []).map((c) => (
                  <li key={c.id} className="flex justify-between py-2">
                    <span>{c.nome}</span>
                    <span className="text-xs text-slate-400">
                      {c.inicio_expediente ? `${String(c.inicio_expediente).slice(0, 5)}–${String(c.fim_expediente ?? "").slice(0, 5)}` : ""}
                    </span>
                  </li>
                ))}
                {!cargos?.length && <li className="py-2 text-slate-400">Nenhum cargo cadastrado.</li>}
              </ul>
              <form action={criarCargo} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Campo rotulo="Novo cargo" name="nome" placeholder="Ex.: Analista fiscal" required />
                  <Campo rotulo="Início expediente" name="inicio_expediente" type="time" />
                  <Campo rotulo="Fim expediente" name="fim_expediente" type="time" />
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <Marcador rotulo="Acessa sábado" name="pode_acessar_sabado" />
                  <Marcador rotulo="Acessa domingo" name="pode_acessar_domingo" />
                  <Botao className="ml-auto">Adicionar</Botao>
                </div>
              </form>
            </Cartao>
          </div>
        </div>
      )}
    </>
  );
}
