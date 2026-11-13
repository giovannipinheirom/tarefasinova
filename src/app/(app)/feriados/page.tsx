import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin, exigirUsuario } from "@/lib/sessao";
import { falha, mensagemErro, sucesso } from "@/lib/acao";
import { data, texto } from "@/lib/formato";
import { Aviso, Botao, Cabecalho, Campo, Cartao, Celula, Selecao, Tabela } from "@/components/ui";

export const metadata = { title: "Feriados" };

async function adicionarFeriado(form: FormData) {
  "use server";
  await exigirAdmin();
  const d = texto(form, "data");
  const nome = texto(form, "nome");
  if (!d || !nome) falha("/feriados", "Informe data e nome.");
  const abrangencia = texto(form, "abrangencia") ?? "nacional";
  const supabase = await createClient();
  const { error } = await supabase.from("feriados").insert({
    data: d,
    nome,
    abrangencia,
    uf: abrangencia === "nacional" ? null : texto(form, "uf")?.toUpperCase(),
    cidade: abrangencia === "municipal" ? texto(form, "cidade") : null,
  });
  if (error) falha("/feriados", mensagemErro(error));
  revalidatePath("/feriados");
  sucesso("/feriados", "Feriado adicionado.");
}

async function removerFeriado(id: string) {
  "use server";
  await exigirAdmin();
  const supabase = await createClient();
  await supabase.from("feriados").delete().eq("id", id);
  revalidatePath("/feriados");
}

export default async function FeriadosPage({ searchParams }: PageProps<"/feriados">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const ano = new Date().getFullYear();
  const supabase = await createClient();
  const { data: feriados } = await supabase
    .from("feriados")
    .select("*")
    .gte("data", `${ano}-01-01`)
    .order("data");

  return (
    <>
      <Cabecalho titulo="Feriados" subtitulo="Usados para ajustar vencimentos e contar dias úteis" />
      <Aviso erro={sp.erro} ok={sp.ok} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Tabela cabecalhos={["Data", "Feriado", "Abrangência", ""]}>
          {(feriados ?? []).map((f) => (
            <tr key={f.id}>
              <Celula>{data(f.data)}</Celula>
              <Celula>{f.nome}</Celula>
              <Celula className="text-slate-500">
                {f.abrangencia}
                {f.uf && ` · ${f.uf}`}
                {f.cidade && ` · ${f.cidade}`}
              </Celula>
              <Celula>
                {eu.admin && (
                  <form action={removerFeriado.bind(null, f.id)}>
                    <button className="text-xs text-red-600 hover:underline">Remover</button>
                  </form>
                )}
              </Celula>
            </tr>
          ))}
        </Tabela>
        {eu.admin && (
          <Cartao titulo="Adicionar feriado">
            <form action={adicionarFeriado} className="space-y-3">
              <Campo rotulo="Data" name="data" type="date" required />
              <Campo rotulo="Nome" name="nome" required />
              <Selecao
                rotulo="Abrangência"
                name="abrangencia"
                opcoes={{ nacional: "Nacional", estadual: "Estadual", municipal: "Municipal" }}
              />
              <div className="grid grid-cols-[80px_1fr] gap-3">
                <Campo rotulo="UF" name="uf" maxLength={2} />
                <Campo rotulo="Cidade" name="cidade" />
              </div>
              <Botao className="w-full">Adicionar</Botao>
            </form>
          </Cartao>
        )}
      </div>
    </>
  );
}
