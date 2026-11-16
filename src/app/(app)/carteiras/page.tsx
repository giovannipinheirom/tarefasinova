import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { departamentoAtivo } from "@/lib/departamento";
import { corDepartamento } from "@/lib/cores";
import { Aviso, Cabecalho, Vazio } from "@/components/ui";
import { um } from "@/lib/formato";
import { QuadroCarteiras, type EmpresaCarteira, type Pessoa } from "./quadro-carteiras";

export const metadata = { title: "Carteiras" };

export default async function CarteirasPage({ searchParams }: PageProps<"/carteiras">) {
  const sp = await searchParams;
  await exigirAdmin();
  const dep = await departamentoAtivo();
  const deptoId = (typeof sp.depto === "string" && dep.lista.some((d) => d.id === sp.depto) ? sp.depto : null) ?? dep.id ?? dep.lista[0]?.id;
  const deptoNome = dep.lista.find((d) => d.id === deptoId)?.nome ?? "";
  const supabase = await createClient();

  const [{ data: emps, error }, { data: membros }, { data: todos }] = await Promise.all([
    supabase.rpc("carteira_departamento", { p_departamento: deptoId }),
    supabase.from("usuario_departamentos").select("usuarios(id, nome, ativo)").eq("departamento_id", deptoId),
    supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  let pessoas: Pessoa[] = (membros ?? [])
    .map((m) => um(m.usuarios) as { id: string; nome: string; ativo: boolean } | null)
    .filter((u): u is { id: string; nome: string; ativo: boolean } => !!u && u.ativo)
    .map(({ id, nome }) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const semMembros = pessoas.length === 0;
  if (semMembros) pessoas = (todos ?? []) as Pessoa[];

  const empresas = ((emps ?? []) as EmpresaCarteira[]).map((e) => ({ ...e, abertas: +e.abertas, atrasadas: +e.atrasadas }));
  const semDono = empresas.filter((e) => !e.usuario_id).length;

  return (
    <>
      <Cabecalho
        titulo="Carteiras"
        subtitulo={`Quem cuida de cada empresa no ${deptoNome} · ${empresas.length} empresa(s), ${semDono} sem responsável`}
      />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {dep.lista.map((d) => (
          <Link
            key={d.id}
            href={`/carteiras?depto=${d.id}`}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${
              d.id === deptoId ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${corDepartamento(d.nome).ponto}`} />
            {d.nome}
          </Link>
        ))}
      </div>
      <Aviso erro={error?.message} />
      {semMembros && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Ninguém está no departamento {deptoNome} ainda, então mostrei toda a equipe. Defina os membros em{" "}
          <Link href="/equipe" className="underline">Equipe</Link>.
        </p>
      )}
      {empresas.length ? (
        <QuadroCarteiras key={deptoId} departamentoId={deptoId!} pessoas={pessoas} empresas={empresas} />
      ) : (
        <Vazio>Nenhuma empresa tem obrigação ativa neste departamento.</Vazio>
      )}
      <p className="mt-2 text-xs text-slate-400">
        Mover uma empresa também repassa as tarefas em aberto dela neste departamento (exceto as que têm responsável exclusivo na obrigação).
      </p>
    </>
  );
}
