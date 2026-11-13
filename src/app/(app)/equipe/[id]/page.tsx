import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Campo, Cartao, LinkBotao, Marcador, Selecao } from "@/components/ui";
import { PERMISSOES_DEPTO } from "@/lib/dominio";
import { salvarUsuario } from "../actions";

export const metadata = { title: "Usuário" };

export default async function UsuarioPage({ params, searchParams }: PageProps<"/equipe/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  await exigirAdmin();
  const supabase = await createClient();
  const [{ data: u }, { data: deptos }, { data: cargos }, { data: usuarios }, { data: vinculos }] = await Promise.all([
    supabase.from("usuarios").select("*").eq("id", id).maybeSingle(),
    supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("cargos").select("id, nome").order("nome"),
    supabase.from("usuarios").select("id, nome").eq("ativo", true).neq("id", id).order("nome"),
    supabase.from("usuario_departamentos").select("*").eq("usuario_id", id),
  ]);
  if (!u) notFound();
  const porDepto = new Map((vinculos ?? []).map((v) => [v.departamento_id, v]));

  return (
    <>
      <Cabecalho titulo={u.nome} subtitulo={u.email} acoes={<LinkBotao href="/equipe" variante="secundario">Voltar</LinkBotao>} />
      <Aviso erro={sp.erro} ok={sp.ok} />
      <form action={salvarUsuario.bind(null, id)} className="space-y-6">
        <Cartao titulo="Dados">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Campo rotulo="Nome" name="nome" defaultValue={u.nome} required />
            <Campo rotulo="Apelido" name="apelido" defaultValue={u.apelido ?? ""} />
            <Campo rotulo="Telefone" name="telefone" defaultValue={u.telefone ?? ""} />
            <Campo rotulo="Nascimento" name="nascimento" type="date" defaultValue={u.nascimento ?? ""} />
            <Selecao
              rotulo="Cargo"
              name="cargo_id"
              defaultValue={u.cargo_id ?? ""}
              vazio="—"
              opcoes={(cargos ?? []).map((c) => [c.id, c.nome] as [string, string])}
            />
            <Selecao
              rotulo="Supervisor"
              name="supervisor_id"
              defaultValue={u.supervisor_id ?? ""}
              vazio="—"
              opcoes={(usuarios ?? []).map((x) => [x.id, x.nome] as [string, string])}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-6">
            <Marcador rotulo="Acesso liberado" name="ativo" defaultChecked={u.ativo} />
            <Marcador rotulo="Administrador (vê e configura tudo)" name="admin" defaultChecked={u.admin} />
          </div>
        </Cartao>

        <Cartao titulo="Departamentos e permissões">
          <div className="space-y-4">
            {(deptos ?? []).map((d) => {
              const v = porDepto.get(d.id);
              return (
                <div key={d.id} className="rounded-lg border border-slate-200 p-3">
                  <Marcador rotulo={d.nome} name={`depto_${d.id}`} defaultChecked={!!v} />
                  <div className="mt-2 grid gap-2 pl-6 sm:grid-cols-2 lg:grid-cols-3">
                    {PERMISSOES_DEPTO.map(([p, rotulo]) => (
                      <Marcador key={p} rotulo={rotulo} name={`${p}_${d.id}`} defaultChecked={!!v?.[p]} />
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
    </>
  );
}
