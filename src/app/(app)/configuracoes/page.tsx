import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { falha, mensagemErro, sucesso } from "@/lib/acao";
import { texto } from "@/lib/formato";
import { Aviso, Botao, Cabecalho, Campo, Cartao } from "@/components/ui";
import { enviarResumos, faltandoResumo } from "@/lib/resumo";
import { dataHora } from "@/lib/formato";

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

async function testarResumo() {
  "use server";
  const eu = await exigirAdmin();
  const falta = faltandoResumo().filter((k) => k !== "CRON_SECRET");
  if (falta.length) falha("/configuracoes", `Configure na Vercel: ${falta.join(", ")}`);
  let r: Awaited<ReturnType<typeof enviarResumos>> | undefined;
  try {
    r = await enviarResumos({ usuarioId: eu.id, alertas: false });
  } catch (e) {
    falha("/configuracoes", (e as Error).message);
  }
  if (r?.erros.length) falha("/configuracoes", r.erros.join(" | "));
  sucesso("/configuracoes", r?.enviados ? "Resumo enviado para o seu e-mail." : "Nada a enviar: você não tem tarefas em aberto nos próximos 7 dias.");
}

async function salvarDestinatarios(form: FormData) {
  "use server";
  await exigirAdmin();
  const marcados = new Set(form.getAll("receber").map(String));
  const todos = form.getAll("usuario").map(String);
  const supabase = await createClient();
  const sim = todos.filter((id) => marcados.has(id));
  const nao = todos.filter((id) => !marcados.has(id));
  if (sim.length) await supabase.from("usuarios").update({ receber_resumo: true }).in("id", sim);
  if (nao.length) await supabase.from("usuarios").update({ receber_resumo: false }).in("id", nao);
  revalidatePath("/configuracoes");
  sucesso("/configuracoes", "Destinatários do resumo salvos.");
}

export default async function ConfiguracoesPage({ searchParams }: PageProps<"/configuracoes">) {
  const sp = await searchParams;
  await exigirAdmin();
  const supabase = await createClient();
  const [{ data: cfg }, { data: categorias }, { data: geracoes }, { data: pessoas }, { data: envios }] = await Promise.all([
    supabase.from("configuracoes").select("*").eq("id", 1).maybeSingle(),
    supabase.from("categorias_tempo").select("id, nome").order("nome"),
    supabase.from("geracoes").select("*").order("executado_em", { ascending: false }).limit(6),
    supabase.from("usuarios").select("id, nome, receber_resumo").eq("ativo", true).order("nome"),
    supabase.from("envios_resumo").select("*").order("executado_em", { ascending: false }).limit(3),
  ]);
  const falta = faltandoResumo();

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

          <Cartao titulo="Resumo diário por e-mail (8h, seg–sex)">
            <p className="mb-3 text-sm text-slate-600">
              Cada pessoa recebe as tarefas atrasadas, de hoje e dos próximos 7 dias. O supervisor do departamento recebe um alerta
              quando o fechamento fica 5 pontos abaixo do ritmo do mês anterior.
            </p>
            {falta.length ? (
              <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
                Para ativar, adicione na Vercel (Settings → Environment Variables): <b>{falta.join(", ")}</b>. Opcional: RESUMO_REMETENTE
                (ex.: Rotina &lt;avisos@seudominio.com.br&gt;, domínio verificado no Resend).
              </p>
            ) : (
              <p className="mb-3 text-xs text-emerald-700">✓ Configurado.</p>
            )}
            {(envios ?? []).map((e) => (
              <p key={e.id} className="text-xs text-slate-500">
                {dataHora(e.executado_em)}: {e.enviados} resumo(s), {e.alertas} alerta(s){e.erro ? <span className="text-red-600"> · erro: {e.erro}</span> : null}
              </p>
            ))}
            <form action={testarResumo} className="mt-3">
              <Botao variante="secundario">Enviar meu resumo agora (teste)</Botao>
            </form>
            <form action={salvarDestinatarios} className="mt-4 border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-medium text-slate-600">Quem recebe</p>
              <div className="max-h-48 space-y-1 overflow-y-auto">
                {(pessoas ?? []).map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input type="hidden" name="usuario" value={p.id} />
                    <input type="checkbox" name="receber" value={p.id} defaultChecked={p.receber_resumo} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
                    {p.nome}
                  </label>
                ))}
              </div>
              <div className="mt-2 flex justify-end">
                <Botao variante="secundario">Salvar destinatários</Botao>
              </div>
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
