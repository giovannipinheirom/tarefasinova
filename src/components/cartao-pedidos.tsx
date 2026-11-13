import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { AreaTexto, Botao, Campo, Cartao, Selo } from "@/components/ui";
import { Copiar } from "@/components/copiar";
import { data as fmtData, dataHora } from "@/lib/formato";
import { linkEmail, linkPortal, linkWhatsApp, mensagemPedido } from "@/lib/portal";
import { criarPedido, encerrarPedido } from "@/app/(app)/pedidos/actions";

const STATUS: Record<string, string> = {
  aberto: "bg-sky-50 text-sky-700 ring-sky-200",
  recebido: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  encerrado: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

/** Pedidos de documentos ao cliente (portal). Usado na ficha do cliente e na da tarefa. */
export async function CartaoPedidos({
  clienteId,
  tarefaId = null,
  voltar,
  tituloPadrao = "",
}: {
  clienteId: string;
  tarefaId?: string | null;
  voltar: string;
  tituloPadrao?: string;
}) {
  const supabase = await createClient();
  let q = supabase
    .from("portal_links")
    .select("id, token, titulo, itens, expira_em, status, criado_em, recebido_em")
    .eq("cliente_id", clienteId)
    .order("criado_em", { ascending: false })
    .limit(10);
  if (tarefaId) q = q.eq("tarefa_id", tarefaId);

  const [{ data: pedidos }, { data: cfg }, { data: cliente }, { data: contatos }, h] = await Promise.all([
    q,
    supabase.from("configuracoes").select("nome_escritorio, url_publica").eq("id", 1).maybeSingle(),
    supabase.from("clientes").select("razao_social, apelido").eq("id", clienteId).maybeSingle(),
    supabase.from("cliente_contatos").select("nome, email, telefone, whatsapp").eq("cliente_id", clienteId).limit(5),
    headers(),
  ]);
  const base = cfg?.url_publica || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const contato = contatos?.find((c) => c.whatsapp || c.telefone) ?? contatos?.[0];
  const contatoEmail = contatos?.find((c) => c.email);

  return (
    <Cartao titulo="Pedir documentos ao cliente">
      {(pedidos ?? []).length > 0 && (
        <ul className="mb-4 space-y-3">
          {(pedidos ?? []).map((p) => {
            const link = linkPortal(base, p.token);
            const msg = mensagemPedido({
              escritorio: cfg?.nome_escritorio ?? "escritório",
              cliente: cliente?.apelido || cliente?.razao_social || "",
              titulo: p.titulo,
              itens: p.itens ?? [],
              link,
              expira: p.expira_em,
            });
            return (
              <li key={p.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{p.titulo}</p>
                  <Selo classe={STATUS[p.status]}>{p.status}</Selo>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  criado {dataHora(p.criado_em)}
                  {p.expira_em && ` · até ${fmtData(p.expira_em)}`}
                  {p.recebido_em && ` · último envio ${dataHora(p.recebido_em)}`}
                </p>
                {p.status !== "encerrado" && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <a href={linkWhatsApp(contato?.whatsapp ?? contato?.telefone, msg)} target="_blank" className="text-xs font-medium text-emerald-700 hover:underline">
                      WhatsApp
                    </a>
                    <a href={linkEmail(contatoEmail?.email, p.titulo, msg)} className="text-xs font-medium text-indigo-700 hover:underline">
                      E-mail
                    </a>
                    <Copiar texto={link} />
                    <a href={link} target="_blank" className="text-xs text-slate-500 hover:underline">Ver como cliente</a>
                    <form action={encerrarPedido.bind(null, p.id, voltar)} className="ml-auto">
                      <button className="text-xs text-slate-400 hover:text-red-600 hover:underline">Encerrar</button>
                    </form>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <form action={criarPedido.bind(null, clienteId, tarefaId, voltar)} className="space-y-3">
        <Campo rotulo="O que você precisa" name="titulo" defaultValue={tituloPadrao} placeholder="Ex.: Documentos para o fechamento de outubro" required />
        <AreaTexto rotulo="Lista de documentos (um por linha)" name="itens" placeholder={"Extrato bancário\nNotas fiscais de entrada\nFolha de ponto"} />
        <Campo rotulo="Prazo para o cliente" name="expira_em" type="date" />
        <Botao variante="secundario" className="w-full">Criar link de envio</Botao>
      </form>
      {!cfg?.url_publica && (
        <p className="mt-3 text-xs text-amber-700">
          O link usa o endereço atual ({base}). Quando o sistema estiver publicado, defina o endereço em Configurações.
        </p>
      )}
    </Cartao>
  );
}
