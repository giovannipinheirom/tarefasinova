import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { Aviso, Botao, Cabecalho, Cartao, LinkBotao } from "@/components/ui";
import { REGIMES } from "@/lib/dominio";
import { um } from "@/lib/formato";
import { configurarCliente } from "../../actions";

export const metadata = { title: "Configurar empresa" };

const REGIMES_PERGUNTA = ["SIMPLES", "PRESUMIDO", "REAL", "MEI", "PF", "IMUNE_ISENTA", "OUTRO"];

function Pergunta({ numero, titulo, ajuda, children }: { numero: number; titulo: string; ajuda?: string; children: React.ReactNode }) {
  return (
    <Cartao>
      <div className="flex gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
          {numero}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-slate-900">{titulo}</h2>
          {ajuda && <p className="mt-0.5 text-sm text-slate-500">{ajuda}</p>}
          <div className="mt-3">{children}</div>
        </div>
      </div>
    </Cartao>
  );
}

function Opcao({ tipo, name, value, rotulo, dica, marcado }: { tipo: "radio" | "checkbox"; name: string; value: string; rotulo: string; dica?: string; marcado: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 px-3 py-2.5 text-sm hover:bg-slate-50 has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50">
      <input type={tipo} name={name} value={value} defaultChecked={marcado} className="mt-0.5 h-4 w-4 text-indigo-600" />
      <span>
        <span className="font-medium text-slate-800">{rotulo}</span>
        {dica && <span className="block text-xs text-slate-500">{dica}</span>}
      </span>
    </label>
  );
}

export default async function ConfigurarClientePage({ params, searchParams }: PageProps<"/clientes/[id]/configurar">) {
  const { id } = await params;
  const sp = await searchParams;
  await exigirAdmin();
  const supabase = await createClient();

  const [{ data: cliente }, { data: parts }, { data: marcadas }, { data: obrigacoes }, { data: vinculos }] = await Promise.all([
    supabase.from("clientes").select("id, razao_social, apelido, regime_tributario").eq("id", id).maybeSingle(),
    supabase.from("particularidades").select("id, nome"),
    supabase.from("cliente_particularidades").select("particularidade_id").eq("cliente_id", id),
    supabase
      .from("obrigacoes")
      .select("id, nome, frequencia, regimes, particularidades_todas, particularidades_alguma, departamentos(nome)")
      .eq("ativa", true)
      .neq("frequencia", "E")
      .order("nome"),
    supabase.from("cliente_obrigacoes").select("obrigacao_id, ativa").eq("cliente_id", id),
  ]);
  if (!cliente) notFound();

  const nomePart = new Map((parts ?? []).map((p) => [p.id, p.nome as string]));
  const tem = new Set((marcadas ?? []).map((m) => nomePart.get(m.particularidade_id)));
  const ativa = new Set((vinculos ?? []).filter((v) => v.ativa).map((v) => v.obrigacao_id));
  const pessoal = tem.has("Tem funcionários") ? "funcionarios" : tem.has("Só pró-labore") ? "prolabore" : "nenhum";

  const comRegra = (o: { regimes: string[]; particularidades_todas: string[]; particularidades_alguma: string[] }) =>
    o.regimes.length + o.particularidades_todas.length + o.particularidades_alguma.length > 0;
  const regra = (o: { regimes: string[]; particularidades_todas: string[]; particularidades_alguma: string[] }) =>
    [
      o.regimes.map((r) => REGIMES[r] ?? r).join(" ou "),
      o.particularidades_todas.map((p) => nomePart.get(p)).join(" e "),
      o.particularidades_alguma.map((p) => nomePart.get(p)).join(" ou "),
    ]
      .filter(Boolean)
      .join(" + ");

  const automaticas = (obrigacoes ?? []).filter(comRegra);
  const perguntas = new Map<string, NonNullable<typeof obrigacoes>>();
  for (const o of (obrigacoes ?? []).filter((o) => !comRegra(o))) {
    const d = um(o.departamentos)?.nome ?? "Outros";
    perguntas.set(d, [...(perguntas.get(d) ?? []), o]);
  }

  return (
    <>
      <Cabecalho
        titulo="Configurar empresa"
        subtitulo={`${cliente.apelido ?? cliente.razao_social} · responda as perguntas e o sistema liga as obrigações certas`}
        acoes={<LinkBotao href={`/clientes/${id}`} variante="secundario">Pular por agora</LinkBotao>}
      />
      <Aviso erro={sp.erro} ok={sp.ok} />

      <form action={configurarCliente.bind(null, id)} className="mx-auto max-w-3xl space-y-4">
        <Pergunta numero={1} titulo="Qual é o regime tributário?">
          <div className="grid gap-2 sm:grid-cols-2">
            {REGIMES_PERGUNTA.map((r) => (
              <Opcao key={r} tipo="radio" name="regime" value={r} rotulo={REGIMES[r]} marcado={cliente.regime_tributario === r} />
            ))}
          </div>
        </Pergunta>

        <Pergunta numero={2} titulo="O que a empresa faz?" ajuda="Marque todas que se aplicam.">
          <div className="grid gap-2 sm:grid-cols-3">
            <Opcao tipo="checkbox" name="atividade" value="Prestador de serviço" rotulo="Prestador de serviço" dica="Emite NF de serviço (ISS)" marcado={tem.has("Prestador de serviço")} />
            <Opcao tipo="checkbox" name="atividade" value="Comércio" rotulo="Comércio" dica="Vende mercadoria (ICMS)" marcado={tem.has("Comércio")} />
            <Opcao tipo="checkbox" name="atividade" value="Indústria" rotulo="Indústria" dica="Fabrica ou industrializa (IPI)" marcado={tem.has("Indústria")} />
          </div>
        </Pergunta>

        <Pergunta numero={3} titulo="Tem folha de pagamento?">
          <div className="grid gap-2 sm:grid-cols-3">
            <Opcao tipo="radio" name="pessoal" value="funcionarios" rotulo="Sim, tem funcionários" marcado={pessoal === "funcionarios"} />
            <Opcao tipo="radio" name="pessoal" value="prolabore" rotulo="Só pró-labore dos sócios" marcado={pessoal === "prolabore"} />
            <Opcao tipo="radio" name="pessoal" value="nenhum" rotulo="Não tem folha" marcado={pessoal === "nenhum"} />
          </div>
        </Pergunta>

        <Pergunta numero={4} titulo="Outras características">
          <div className="grid gap-2 sm:grid-cols-3">
            <Opcao tipo="checkbox" name="extra" value="Retenções na fonte" rotulo="Faz ou sofre retenções" dica="INSS, IR, PIS/COFINS/CSLL retidos (EFD-Reinf)" marcado={tem.has("Retenções na fonte")} />
            <Opcao tipo="checkbox" name="extra" value="Empregador doméstico" rotulo="Empregador doméstico" dica="Pessoa física com empregado doméstico" marcado={tem.has("Empregador doméstico")} />
            <Opcao tipo="checkbox" name="extra" value="Profissional liberal (PF)" rotulo="Profissional liberal (PF)" dica="Carnê-leão / livro-caixa" marcado={tem.has("Profissional liberal (PF)")} />
          </div>
        </Pergunta>

        {automaticas.length > 0 && (
          <Cartao titulo="Estas entram sozinhas, conforme as respostas acima">
            <ul className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              {automaticas.map((o) => (
                <li key={o.id} className="flex justify-between gap-2 border-b border-slate-100 py-1">
                  <span className="font-medium text-slate-700">{o.nome}</span>
                  <span className="text-right text-xs text-slate-500">{regra(o)}</span>
                </li>
              ))}
            </ul>
          </Cartao>
        )}

        <Pergunta
          numero={5}
          titulo="Quais destas obrigações a empresa também tem?"
          ajuda="Marque só as que valem para esta empresa. As que já estão ligadas vêm marcadas."
        >
          <div className="space-y-4">
            {[...perguntas.entries()].map(([depto, lista]) => (
              <fieldset key={depto}>
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{depto}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {lista.map((o) => (
                    <span key={o.id}>
                      <input type="hidden" name="perguntada" value={o.id} />
                      <Opcao tipo="checkbox" name="obrigacao" value={o.id} rotulo={o.nome} marcado={ativa.has(o.id)} />
                    </span>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </Pergunta>

        <div className="flex justify-end gap-2 pb-8">
          <LinkBotao href={`/clientes/${id}`} variante="secundario">Cancelar</LinkBotao>
          <Botao>Concluir configuração</Botao>
        </div>
      </form>
    </>
  );
}

