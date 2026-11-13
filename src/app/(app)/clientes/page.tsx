import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Campo, Celula, LinkBotao, Selecao, Selo, Tabela, Vazio } from "@/components/ui";
import { REGIMES, STATUS_CLIENTE } from "@/lib/dominio";
import { documento, moeda } from "@/lib/formato";

export const metadata = { title: "Clientes" };

export default async function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  const sp = await searchParams;
  const eu = await exigirUsuario();
  const busca = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = typeof sp.status === "string" ? sp.status : "ativo";
  const regime = typeof sp.regime === "string" ? sp.regime : "";

  const supabase = await createClient();
  let q = supabase
    .from("clientes")
    .select("id, tipo_inscricao, inscricao, razao_social, apelido, regime_tributario, status, honorario, cidade, uf")
    .order("razao_social")
    .limit(500);
  if (status) q = q.eq("status", status);
  if (regime) q = q.eq("regime_tributario", regime);
  if (busca) {
    const s = busca.replace(/[%,()]/g, " ");
    const digitos = busca.replace(/\D/g, "");
    q = q.or(
      [`razao_social.ilike.%${s}%`, `apelido.ilike.%${s}%`, digitos.length >= 3 ? `inscricao.ilike.%${digitos}%` : null]
        .filter(Boolean)
        .join(","),
    );
  }
  const { data: clientes, error } = await q;

  return (
    <>
      <Cabecalho
        titulo="Clientes"
        subtitulo={`${clientes?.length ?? 0} cliente(s)`}
        acoes={
          eu.admin && (
            <>
              <LinkBotao href="/clientes/importar" variante="secundario">Importar planilha</LinkBotao>
              <LinkBotao href="/clientes/novo">Novo cliente</LinkBotao>
            </>
          )
        }
      />
      <Aviso erro={sp.erro ?? error?.message} ok={sp.ok} />
      <form className="mb-4 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
        <Campo rotulo="Buscar" name="q" defaultValue={busca} placeholder="Nome, apelido ou CNPJ/CPF" />
        <Selecao rotulo="Status" name="status" opcoes={STATUS_CLIENTE} vazio="Todos" defaultValue={status} />
        <Selecao rotulo="Regime" name="regime" opcoes={REGIMES} vazio="Todos" defaultValue={regime} />
        <Botao variante="secundario">Filtrar</Botao>
      </form>

      {clientes?.length ? (
        <Tabela cabecalhos={["Cliente", "Documento", "Regime", "Cidade", "Honorário", "Status"]}>
          {clientes.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <Celula>
                <Link href={`/clientes/${c.id}`} className="font-medium text-indigo-700 hover:underline">
                  {c.razao_social}
                </Link>
                {c.apelido && <span className="ml-2 text-xs text-slate-400">{c.apelido}</span>}
              </Celula>
              <Celula className="font-mono text-xs">{documento(c.tipo_inscricao, c.inscricao)}</Celula>
              <Celula>{c.regime_tributario ? REGIMES[c.regime_tributario] : "—"}</Celula>
              <Celula>{c.cidade ? `${c.cidade}/${c.uf ?? ""}` : "—"}</Celula>
              <Celula>{moeda(c.honorario)}</Celula>
              <Celula>
                <Selo classe={c.status === "ativo" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : undefined}>
                  {STATUS_CLIENTE[c.status] ?? c.status}
                </Selo>
              </Celula>
            </tr>
          ))}
        </Tabela>
      ) : (
        <Vazio>Nenhum cliente encontrado.</Vazio>
      )}
    </>
  );
}
