import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { corDepartamento } from "@/lib/cores";
import { dataHora, hojeISO, somarDias, um } from "@/lib/formato";
import {
  Aviso,
  Botao,
  Cabecalho,
  Campo,
  Cartao,
  LinkBotao,
  Marcador,
  Selecao,
} from "@/components/ui";
import { PERMISSOES_DEPTO } from "@/lib/dominio";
import { LinhaTarefa } from "../../meu-dia/linha-tarefa";
import { paraItem, SELECT_ITEM, type LinhaItem } from "../../meu-dia/itens";
import { definirAcesso, repassarUsuario, salvarUsuario } from "../actions";
import type { MembroEquipe } from "../page";

export const metadata = { title: "Pessoa" };

const ABAS = [
  ["tarefas", "Tarefas"],
  ["carteira", "Carteira"],
  ["cadastro", "Cadastro e acesso"],
] as const;

export default async function UsuarioPage({
  params,
  searchParams,
}: PageProps<"/equipe/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const eu = await exigirUsuario();
  if (!eu.admin && eu.id !== id) redirect("/equipe");
  const aba = (
    typeof sp.aba === "string" && ABAS.some(([k]) => k === sp.aba)
      ? sp.aba
      : "tarefas"
  ) as (typeof ABAS)[number][0];
  const hoje = hojeISO();
  const supabase = await createClient();

  const [{ data: u }, { data: equipe }] = await Promise.all([
    supabase.from("usuarios").select("*").eq("id", id).maybeSingle(),
    supabase.rpc("gestao_equipe"),
  ]);
  if (!u) notFound();
  const m = ((equipe ?? []) as MembroEquipe[]).find((x) => x.id === id);
  const outros = ((equipe ?? []) as MembroEquipe[]).filter(
    (x) => x.ativo && x.id !== id,
  );

  return (
    <>
      <Cabecalho
        titulo={u.nome}
        subtitulo={`${u.email}${m?.cargo ? ` · ${m.cargo}` : ""}${u.ultimo_login ? ` · último acesso ${dataHora(u.ultimo_login)}` : ""}`}
        acoes={
          <LinkBotao href="/equipe" variante="secundario">
            Voltar
          </LinkBotao>
        }
      />
      <Aviso erro={sp.erro} ok={sp.ok} />

      {!u.ativo && (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Esta conta está sem acesso. Marque “Acesso liberado” em Cadastro e
          acesso.
        </p>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Em aberto", m?.abertas ?? 0, "text-slate-900"],
          ["Atrasadas", m?.atrasadas ?? 0, "text-red-600"],
          ["Vencem hoje", m?.hoje ?? 0, "text-amber-600"],
          ["Próx. 7 dias", m?.semana ?? 0, "text-indigo-700"],
          ["Aguardando cliente", m?.pendencias ?? 0, "text-amber-700"],
          ["Feitas no mês", m?.feitas_mes ?? 0, "text-emerald-700"],
        ].map(([r, n, cor]) => (
          <div
            key={r as string}
            className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
          >
            <p className="text-xs text-slate-500">{r}</p>
            <p className={`mt-0.5 text-xl font-semibold tabular-nums ${cor}`}>
              {String(n)}
            </p>
          </div>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(m?.departamentos ?? []).map((d) => (
          <span
            key={d}
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${corDepartamento(d).selo}`}
          >
            {d}
          </span>
        ))}
        {m?.supervisiona.length ? (
          <span className="text-xs text-emerald-700">
            supervisor de {m.supervisiona.join(", ")}
          </span>
        ) : null}
      </div>

      <nav className="mb-5 flex gap-1 border-b border-slate-200">
        {ABAS.filter(([k]) => eu.admin || k !== "cadastro").map(([k, r]) => (
          <Link
            key={k}
            href={`/equipe/${id}?aba=${k}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${aba === k ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {r}
            {k === "carteira" && m?.empresas ? (
              <span className="ml-1 text-xs text-slate-400">{m.empresas}</span>
            ) : null}
          </Link>
        ))}
      </nav>

      {aba === "tarefas" && (
        <AbaTarefas
          id={id}
          hoje={hoje}
          admin={eu.admin}
          outros={outros}
          departamentos={m?.departamento_ids ?? []}
          nomesDepto={m?.departamentos ?? []}
        />
      )}
      {aba === "carteira" && <AbaCarteira id={id} admin={eu.admin} />}
      {aba === "cadastro" && eu.admin && <AbaCadastro id={id} u={u} />}
    </>
  );
}

async function AbaTarefas({
  id,
  hoje,
  admin,
  outros,
  departamentos,
  nomesDepto,
}: {
  id: string;
  hoje: string;
  admin: boolean;
  outros: MembroEquipe[];
  departamentos: string[];
  nomesDepto: string[];
}) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tarefas")
    .select(SELECT_ITEM)
    .eq("responsavel_id", id)
    .eq("estado", "aberta")
    .order("data_vencimento", { ascending: true, nullsFirst: false })
    .limit(400);
  const itens = ((data ?? []) as unknown as LinhaItem[]).map(paraItem);
  const em7 = somarDias(hoje, 7);
  const grupos: [string, string, typeof itens][] = [
    ["Atrasadas", "text-red-600", itens.filter((t) => t.venc && t.venc < hoje)],
    ["Vencem hoje", "text-amber-600", itens.filter((t) => t.venc === hoje)],
    [
      "Próximos 7 dias",
      "text-indigo-700",
      itens.filter((t) => t.venc && t.venc > hoje && t.venc <= em7),
    ],
    [
      "Mais adiante",
      "text-slate-600",
      itens.filter((t) => !t.venc || t.venc > em7),
    ],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        {!itens.length && (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Nenhuma tarefa em aberto com esta pessoa.{" "}
            {admin && (
              <Link
                href="/carteiras"
                className="text-indigo-700 hover:underline"
              >
                Distribuir carteiras
              </Link>
            )}
          </p>
        )}
        {grupos
          .filter(([, , l]) => l.length)
          .map(([titulo, cor, lista]) => (
            <section
              key={titulo}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <h2 className={`mb-2 text-sm font-semibold ${cor}`}>
                {titulo}{" "}
                <span className="font-normal text-slate-400">
                  · {lista.length}
                </span>
              </h2>
              <ul>
                {lista.map((t) => (
                  <LinhaTarefa key={t.id} t={t} hoje={hoje} />
                ))}
              </ul>
            </section>
          ))}
        {itens.length === 400 && (
          <p className="text-xs text-slate-400">
            Mostrando as 400 primeiras. Veja todas em Tarefas filtrando pelo
            responsável.
          </p>
        )}
      </div>

      {admin && (
        <aside>
          <Cartao titulo="Repassar trabalho">
            <form action={repassarUsuario.bind(null, id)} className="space-y-3">
              <p className="text-xs text-slate-500">
                Para férias, afastamento ou mudança de função. Move as tarefas
                em aberto desta pessoa.
              </p>
              <Selecao
                rotulo="Para quem"
                name="para"
                vazio="Escolha…"
                opcoes={[
                  ["__sem", "— deixar sem responsável —"],
                  ...outros.map((o) => [o.id, o.nome] as [string, string]),
                ]}
                required
              />
              <Selecao
                rotulo="De qual departamento"
                name="departamento_id"
                vazio="Todos"
                opcoes={departamentos.map(
                  (d, i) => [d, nomesDepto[i] ?? d] as [string, string],
                )}
              />
              <Marcador
                rotulo="Levar também a carteira de empresas"
                name="carteira"
                defaultChecked
              />
              <Botao className="w-full">Repassar</Botao>
            </form>
          </Cartao>
        </aside>
      )}
    </div>
  );
}

async function AbaCarteira({ id, admin }: { id: string; admin: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("cliente_responsaveis")
    .select(
      "cliente_id, departamento_id, clientes(apelido, razao_social, regime_tributario), departamentos(nome)",
    )
    .eq("usuario_id", id);
  const porDepto = new Map<
    string,
    {
      depId: string;
      empresas: { id: string; nome: string; regime: string | null }[];
    }
  >();
  for (const r of data ?? []) {
    const d = um(r.departamentos)?.nome ?? "—";
    const c = um(r.clientes);
    const g = porDepto.get(d) ?? {
      depId: r.departamento_id as string,
      empresas: [] as { id: string; nome: string; regime: string | null }[],
    };
    g.empresas.push({
      id: r.cliente_id,
      nome: c?.apelido || c?.razao_social || "—",
      regime: c?.regime_tributario ?? null,
    });
    porDepto.set(d, g);
  }
  if (!porDepto.size)
    return (
      <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        Nenhuma empresa na carteira desta pessoa.{" "}
        {admin && (
          <Link href="/carteiras" className="text-indigo-700 hover:underline">
            Montar carteiras
          </Link>
        )}
      </p>
    );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {[...porDepto.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([dep, g]) => (
          <section
            key={dep}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${corDepartamento(dep).ponto}`}
                />
                {dep}{" "}
                <span className="font-normal text-slate-400">
                  · {g.empresas.length}
                </span>
              </h2>
              {admin && (
                <Link
                  href={`/carteiras?depto=${g.depId}`}
                  className="text-xs text-indigo-700 hover:underline"
                >
                  editar carteira
                </Link>
              )}
            </div>
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto text-sm">
              {g.empresas
                .sort((a, b) => a.nome.localeCompare(b.nome))
                .map((e) => (
                  <li key={e.id} className="flex justify-between py-1.5">
                    <Link
                      href={`/empresas/${e.id}`}
                      className="text-slate-800 hover:text-indigo-700"
                    >
                      {e.nome}
                    </Link>
                    <span className="text-xs text-slate-400">
                      {e.regime ?? ""}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

async function AbaCadastro({
  id,
  u,
}: {
  id: string;
  u: Record<string, unknown> & {
    nome: string;
    ativo: boolean;
    admin: boolean;
    receber_resumo: boolean;
    trocar_senha: boolean;
  };
}) {
  const supabase = await createClient();
  const [
    { data: deptos },
    { data: cargos },
    { data: usuarios },
    { data: vinculos },
  ] = await Promise.all([
    supabase
      .from("departamentos")
      .select("id, nome")
      .eq("ativo", true)
      .order("nome"),
    supabase.from("cargos").select("id, nome").order("nome"),
    supabase
      .from("usuarios")
      .select("id, nome")
      .eq("ativo", true)
      .neq("id", id)
      .order("nome"),
    supabase.from("usuario_departamentos").select("*").eq("usuario_id", id),
  ]);
  const porDepto = new Map((vinculos ?? []).map((v) => [v.departamento_id, v]));
  const s = (k: string) => (u[k] as string | null) ?? "";

  return (
    <div className="space-y-6">
      <Cartao titulo="Acesso (login)">
        <form
          action={definirAcesso.bind(null, id)}
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        >
          <Campo
            rotulo="E-mail de login"
            name="email"
            type="email"
            defaultValue={s("email")}
            autoComplete="off"
          />
          <Campo
            rotulo="Nova senha provisória"
            name="senha"
            type="text"
            minLength={6}
            placeholder="deixe vazio para não mudar"
            autoComplete="new-password"
          />
          <Botao variante="secundario">Salvar acesso</Botao>
        </form>
        <p className="mt-2 text-xs text-slate-500">
          {u.trocar_senha
            ? "⏳ A pessoa ainda precisa trocar a senha provisória no próximo acesso."
            : "Ao definir uma nova senha, a pessoa é obrigada a trocá-la no próximo acesso."}
        </p>
      </Cartao>
      <form action={salvarUsuario.bind(null, id)} className="space-y-6">
        <Cartao titulo="Dados">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Campo rotulo="Nome" name="nome" defaultValue={u.nome} required />
            <Campo
              rotulo="Apelido"
              name="apelido"
              defaultValue={s("apelido")}
            />
            <Campo
              rotulo="Telefone"
              name="telefone"
              defaultValue={s("telefone")}
            />
            <Campo
              rotulo="Nascimento"
              name="nascimento"
              type="date"
              defaultValue={s("nascimento")}
            />
            <Selecao
              rotulo="Cargo"
              name="cargo_id"
              defaultValue={s("cargo_id")}
              vazio="—"
              opcoes={(cargos ?? []).map(
                (c) => [c.id, c.nome] as [string, string],
              )}
            />
            <Selecao
              rotulo="Supervisor"
              name="supervisor_id"
              defaultValue={s("supervisor_id")}
              vazio="—"
              opcoes={(usuarios ?? []).map(
                (x) => [x.id, x.nome] as [string, string],
              )}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-6">
            <Marcador
              rotulo="Acesso liberado"
              name="ativo"
              defaultChecked={u.ativo}
            />
            <Marcador
              rotulo="Administrador (vê e configura tudo)"
              name="admin"
              defaultChecked={u.admin}
            />
            <Marcador
              rotulo="Recebe o resumo diário por e-mail"
              name="receber_resumo"
              defaultChecked={u.receber_resumo}
            />
          </div>
        </Cartao>

        <Cartao titulo="Departamentos e permissões">
          <p className="mb-3 text-xs text-slate-500">
            A pessoa só vê as tarefas e empresas dos departamentos marcados (a
            não ser que seja administradora).
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            {(deptos ?? []).map((d) => {
              const v = porDepto.get(d.id);
              return (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-200 p-3"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${corDepartamento(d.nome).ponto}`}
                    />
                    <Marcador
                      rotulo={d.nome}
                      name={`depto_${d.id}`}
                      defaultChecked={!!v}
                    />
                  </div>
                  <div className="mt-2 grid gap-1.5 pl-6 sm:grid-cols-2">
                    {PERMISSOES_DEPTO.map(([p, rotulo]) => (
                      <Marcador
                        key={p}
                        rotulo={rotulo}
                        name={`${p}_${d.id}`}
                        defaultChecked={!!v?.[p]}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Cartao>
        <div className="flex justify-end">
          <Botao>Salvar</Botao>
        </div>
      </form>
    </div>
  );
}
