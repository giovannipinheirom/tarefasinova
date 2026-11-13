import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { falha, mensagemErro, sucesso } from "@/lib/acao";
import { texto } from "@/lib/formato";
import { Aviso, Botao, Cabecalho, Campo, Cartao } from "@/components/ui";

export const metadata = { title: "Configurações" };

async function salvar(form: FormData) {
  "use server";
  await exigirAdmin();
  const url = texto(form, "url_publica");
  if (url && !/^https?:\/\/[^\s]+$/.test(url)) falha("/configuracoes", "O endereço precisa começar com https://");
  const supabase = await createClient();
  const { error } = await supabase
    .from("configuracoes")
    .update({
      nome_escritorio: texto(form, "nome_escritorio") ?? "Nosso escritório",
      email_contato: texto(form, "email_contato"),
      whatsapp: texto(form, "whatsapp"),
      url_publica: url?.replace(/\/$/, "") ?? null,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", 1);
  if (error) falha("/configuracoes", mensagemErro(error));
  revalidatePath("/", "layout");
  sucesso("/configuracoes", "Configurações salvas.");
}

async function adicionarCategoria(form: FormData) {
  "use server";
  await exigirAdmin();
  const nome = texto(form, "nome");
  if (!nome) return;
  const supabase = await createClient();
  const { error } = await supabase.from("categorias_tempo").insert({ nome });
  if (error) falha("/configuracoes", mensagemErro(error));
  revalidatePath("/configuracoes");
}

export default async function ConfiguracoesPage({ searchParams }: PageProps<"/configuracoes">) {
  const sp = await searchParams;
  await exigirAdmin();
  const supabase = await createClient();
  const [{ data: cfg }, { data: categorias }, { data: geracoes }] = await Promise.all([
    supabase.from("configuracoes").select("*").eq("id", 1).maybeSingle(),
    supabase.from("categorias_tempo").select("id, nome").order("nome"),
    supabase.from("geracoes").select("*").order("executado_em", { ascending: false }).limit(6),
  ]);

  return (
    <>
      <Cabecalho titulo="Configurações" subtitulo="Dados do escritório usados no portal e nas mensagens aos clientes" />
      <Aviso erro={sp.erro} ok={sp.ok} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <form action={salvar}>
          <Cartao titulo="Escritório">
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Nome do escritório" name="nome_escritorio" defaultValue={cfg?.nome_escritorio ?? ""} required />
              <Campo rotulo="E-mail de contato" name="email_contato" type="email" defaultValue={cfg?.email_contato ?? ""} />
              <Campo rotulo="WhatsApp" name="whatsapp" defaultValue={cfg?.whatsapp ?? ""} placeholder="(11) 99999-9999" />
              <Campo
                rotulo="Endereço público do sistema"
                name="url_publica"
                defaultValue={cfg?.url_publica ?? ""}
                placeholder="https://rotina.seuescritorio.com.br"
                dica="Usado nos links enviados aos clientes. Preencha depois de publicar o sistema."
              />
            </div>
            <div className="mt-4 flex justify-end">
              <Botao>Salvar</Botao>
            </div>
          </Cartao>
        </form>

        <div className="space-y-6">
          <Cartao titulo="Categorias de horas">
            <ul className="mb-3 space-y-1 text-sm">
              {(categorias ?? []).map((c) => <li key={c.id}>{c.nome}</li>)}
            </ul>
            <form action={adicionarCategoria} className="flex gap-2">
              <input name="nome" placeholder="Nova categoria" className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <Botao variante="secundario">Adicionar</Botao>
            </form>
          </Cartao>

          <Cartao titulo="Geração automática (dia 1º, 6h)">
            {(geracoes ?? []).length ? (
              <ul className="space-y-1 text-sm">
                {(geracoes ?? []).map((g) => (
                  <li key={g.id} className="flex justify-between">
                    <span>Competência {String(g.competencia).slice(5, 7)}/{String(g.competencia).slice(0, 4)}</span>
                    <span className="text-slate-500">{g.tarefas_criadas} tarefa(s)</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">Ainda não rodou. A primeira execução é no próximo dia 1º.</p>
            )}
          </Cartao>
        </div>
      </div>
    </>
  );
}
