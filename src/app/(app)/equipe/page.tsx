import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { um } from "@/lib/formato";
import { Aviso, Botao, Cabecalho, Campo, Cartao, Celula, Marcador, Selecao, Selo, Tabela } from "@/components/ui";
import { alternarDepartamento, criarCargo, criarDepartamento } from "./actions";

export const metadata = { title: "Equipe" };

export default async function EquipePage({ searchParams }: PageProps<"/equipe">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const supabase = await createClient();
  const [{ data: usuarios }, { data: deptos }, { data: cargos }] = await Promise.all([
    supabase
      .from("usuarios")
      .select("id, nome, email, admin, ativo, cargos(nome), usuario_departamentos(departamentos(nome))")
      .order("ativo", { ascending: true })
      .order("nome"),
    supabase
      .from("departamentos")
      .select("id, nome, ativo, supervisor:usuarios!departamentos_supervisor_id_fkey(nome)")
      .order("nome"),
    supabase.from("cargos").select("id, nome, inicio_expediente, fim_expediente").order("nome"),
  ]);
  const opcoesUsuarios: [string, string][] = (usuarios ?? []).filter((u) => u.ativo).map((u) => [u.id, u.nome]);
  const pendentes = (usuarios ?? []).filter((u) => !u.ativo).length;

  return (
    <>
      <Cabecalho
        titulo="Equipe"
        subtitulo={pendentes ? `${pendentes} conta(s) aguardando liberação` : "Usuários, departamentos e cargos"}
      />
      <Aviso erro={sp.erro} ok={sp.ok} />

      <div className="space-y-6">
        <Tabela cabecalhos={["Nome", "E-mail", "Cargo", "Departamentos", "Acesso"]}>
          {(usuarios ?? []).map((u) => (
            <tr key={u.id} className="hover:bg-slate-50">
              <Celula>
                {eu.admin ? (
                  <Link href={`/equipe/${u.id}`} className="font-medium text-indigo-700 hover:underline">
                    {u.nome}
                  </Link>
                ) : (
                  u.nome
                )}
              </Celula>
              <Celula className="text-slate-500">{u.email}</Celula>
              <Celula>{um(u.cargos)?.nome ?? "—"}</Celula>
              <Celula>
                {(u.usuario_departamentos ?? [])
                  .map((d) => um(d.departamentos)?.nome)
                  .join(", ") || "—"}
              </Celula>
              <Celula>
                {!u.ativo ? (
                  <Selo classe="bg-amber-50 text-amber-800 ring-amber-200">Aguardando liberação</Selo>
                ) : u.admin ? (
                  <Selo classe="bg-indigo-50 text-indigo-700 ring-indigo-200">Administrador</Selo>
                ) : (
                  <Selo>Equipe</Selo>
                )}
              </Celula>
            </tr>
          ))}
        </Tabela>

        <div className="grid gap-6 lg:grid-cols-2">
          <Cartao titulo="Departamentos">
            <ul className="mb-4 divide-y divide-slate-100 text-sm">
              {(deptos ?? []).map((d) => (
                <li key={d.id} className="flex items-center justify-between py-2">
                  <span className={d.ativo ? "" : "text-slate-400 line-through"}>
                    {d.nome}
                    {um(d.supervisor)?.nome && (
                      <span className="ml-2 text-xs text-slate-400">supervisor: {um(d.supervisor)?.nome}</span>
                    )}
                  </span>
                  {eu.admin && (
                    <form action={alternarDepartamento.bind(null, d.id, !d.ativo)}>
                      <button className="text-xs text-slate-500 hover:underline">{d.ativo ? "Desativar" : "Reativar"}</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {eu.admin && (
              <form action={criarDepartamento} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <Campo rotulo="Novo departamento" name="nome" placeholder="Ex.: Fiscal" required />
                <Selecao rotulo="Supervisor" name="supervisor_id" opcoes={opcoesUsuarios} vazio="—" />
                <Botao>Adicionar</Botao>
              </form>
            )}
          </Cartao>

          <Cartao titulo="Cargos">
            <ul className="mb-4 divide-y divide-slate-100 text-sm">
              {(cargos ?? []).map((c) => (
                <li key={c.id} className="flex justify-between py-2">
                  <span>{c.nome}</span>
                  <span className="text-xs text-slate-400">
                    {c.inicio_expediente
                      ? `${String(c.inicio_expediente).slice(0, 5)}–${String(c.fim_expediente ?? "").slice(0, 5)}`
                      : ""}
                  </span>
                </li>
              ))}
              {!cargos?.length && <li className="py-2 text-slate-400">Nenhum cargo cadastrado.</li>}
            </ul>
            {eu.admin && (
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
            )}
          </Cartao>
        </div>
      </div>
    </>
  );
}
