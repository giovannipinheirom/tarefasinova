import { createClient } from "@/lib/supabase/server";
import { competencia, data, dataHora } from "@/lib/formato";
import { EnviarDocumentos } from "./enviar-documentos";

export const metadata = { title: "Envio de documentos", robots: { index: false, follow: false } };

type Dados = {
  escritorio: { nome: string; email: string | null; whatsapp: string | null };
  cliente: { nome: string };
  pedido: { titulo: string; instrucoes: string | null; itens: string[]; expira_em: string | null; status: string };
  enviados: { nome: string; criado_em: string }[];
  publicadas: { assunto: string; competencia: string | null; vencimento: string | null; estado: string; anexos: { id: string; nome: string }[] }[];
};

export default async function PortalPage({ params }: PageProps<"/portal/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const { data: d } = await supabase.rpc("portal_abrir", { p_token: token });
  const dados = d as Dados | null;

  if (!dados) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-lg font-semibold">Link indisponível</h1>
          <p className="mt-2 text-sm text-slate-500">
            Este link expirou ou foi encerrado. Fale com o escritório para receber um novo.
          </p>
        </div>
      </main>
    );
  }
  const { escritorio, cliente, pedido, enviados, publicadas } = dados;

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <header className="mb-6">
        <p className="text-sm font-medium text-indigo-700">{escritorio.nome}</p>
        <h1 className="mt-1 text-xl font-semibold text-slate-900">Olá, {cliente.nome}</h1>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-900">{pedido.titulo}</h2>
        {pedido.instrucoes && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{pedido.instrucoes}</p>}
        {pedido.itens.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm">
            {pedido.itens.map((i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                {i}
              </li>
            ))}
          </ul>
        )}
        {pedido.expira_em && <p className="mt-4 text-xs text-slate-500">Envie até {data(pedido.expira_em)}.</p>}
        <div className="mt-5">
          <EnviarDocumentos token={token} />
        </div>
        {enviados.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Já recebemos</p>
            <ul className="space-y-1 text-sm">
              {enviados.map((e, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="truncate">✓ {e.nome}</span>
                  <span className="shrink-0 text-xs text-slate-400">{dataHora(e.criado_em)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {publicadas.length > 0 && (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 font-semibold text-slate-900">Guias e documentos do escritório</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {publicadas.map((t, i) => (
              <li key={i} className="py-2.5">
                <div className="flex justify-between gap-3">
                  <span className="font-medium">{t.assunto}</span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {t.competencia && `comp. ${competencia(t.competencia)} · `}vence {data(t.vencimento)}
                  </span>
                </div>
                {t.anexos.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {t.anexos.map((a) => (
                      <a key={a.id} href={`/portal/${token}/arquivo/${a.id}`} className="text-xs text-indigo-700 hover:underline">
                        ↓ {a.nome}
                      </a>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(escritorio.email || escritorio.whatsapp) && (
        <footer className="mt-8 text-center text-xs text-slate-400">
          Dúvidas? {escritorio.email && <a href={`mailto:${escritorio.email}`} className="underline">{escritorio.email}</a>}
          {escritorio.whatsapp && (
            <>
              {escritorio.email && " · "}
              <a href={`https://wa.me/${escritorio.whatsapp.replace(/\D/g, "")}`} className="underline">WhatsApp</a>
            </>
          )}
        </footer>
      )}
    </main>
  );
}
