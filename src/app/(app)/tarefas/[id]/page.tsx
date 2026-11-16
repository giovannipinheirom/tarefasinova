import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/sessao";
import { AreaTexto, Aviso, Botao, Cabecalho, Campo, Cartao, LinkBotao, Selecao, Selo } from "@/components/ui";
import { SeloSituacao } from "@/components/selo-situacao";
import { FREQUENCIAS, TIPOS_ATIVIDADE, situacaoDe } from "@/lib/dominio";
import { competencia, data, dataHora, hojeISO, um } from "@/lib/formato";
import { comentar, concluir, dispensar, finalizar, marcarAtividade, prorrogar, reabrir, salvarDetalhes } from "../actions";
import { removerAnexo } from "../anexos-actions";
import { registrarHoras, removerApontamento } from "../horas-actions";
import { alternarPublicacao } from "../../pedidos/actions";
import { CartaoPedidos } from "@/components/cartao-pedidos";
import { EnviarAnexos } from "./enviar-anexos";
import { EditarTarefa } from "./editar-tarefa";

function horas(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? String(m).padStart(2, "0") : ""}` : `${m}min`;
}

function tamanho(bytes: number | null) {
  if (bytes == null) return "—";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

export const metadata = { title: "Tarefa" };

const STATUS_SOLICITACAO: Record<string, string> = {
  solicitado: "Solicitado",
  iniciado: "Iniciado",
  aguardando_resposta: "Aguardando resposta",
  impedimento: "Impedimento",
  concluido: "Concluído",
};

const TIPOS_COM_VALOR = new Set(["B", "F", "G", "D", "Z"]);

export default async function TarefaPage({ params, searchParams }: PageProps<"/tarefas/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const eu = await exigirUsuario();
  const [
    { data: t },
    { data: atividades },
    { data: andamentos },
    { data: usuarios },
    { data: anexos },
    { data: apontamentos },
    { data: categoriasTempo },
  ] = await Promise.all([
    supabase
      .from("tarefas")
      .select(
        "*, clientes(id, razao_social, apelido), departamentos(nome), obrigacoes(id, nome, frequencia, descricao), criador:usuarios!tarefas_criador_id_fkey(nome), concluidor:usuarios!tarefas_concluidor_id_fkey(nome), finalizador:usuarios!tarefas_finalizador_id_fkey(nome)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("tarefa_atividades").select("*, feita_por_u:usuarios(nome)").eq("tarefa_id", id).order("ordem"),
    supabase.from("tarefa_andamentos").select("*, usuarios(nome)").eq("tarefa_id", id).order("criado_em", { ascending: false }),
    supabase.from("usuarios").select("id, nome").eq("ativo", true).order("nome"),
    supabase
      .from("anexos")
      .select("id, nome, tamanho, storage_path, criado_em, atividade_id, enviado_pelo_cliente, usuarios(nome)")
      .eq("tarefa_id", id)
      .order("criado_em", { ascending: false }),
    supabase
      .from("apontamentos")
      .select("id, data, minutos, descricao, usuario_id, usuarios(nome), categorias_tempo(nome)")
      .eq("tarefa_id", id)
      .order("data", { ascending: false }),
    supabase.from("categorias_tempo").select("id, nome").order("nome"),
  ]);
  const totalMin = (apontamentos ?? []).reduce((s, a) => s + a.minutos, 0);
  if (!t) notFound();
  const anexoPorCaminho = new Map((anexos ?? []).map((a) => [a.storage_path, a.id]));
  const atividadesArquivo = (atividades ?? []).filter((a) => ["A", "V", "N", "D", "P", "H"].includes(a.tipo));

  const hoje = hojeISO();
  const sit = situacaoDe(t, hoje);
  const cli = um(t.clientes);
  const obr = um(t.obrigacoes);
  const aberta = t.estado === "aberta";
  const pendentesObrig = (atividades ?? []).filter((a) => a.obrigatoria && !a.feita).length;

  return (
    <>
      <Cabecalho
        titulo={t.assunto}
        subtitulo={
          <span className="flex flex-wrap items-center gap-2">
            <SeloSituacao s={sit} />
            <span>#{t.numero}</span>
            <span>· {um(t.departamentos)?.nome}</span>
            {cli && (
              <>
                · <Link href={`/clientes/${cli.id}`} className="text-indigo-700 hover:underline">{cli.razao_social}</Link>
              </>
            )}
            {t.competencia && <span>· competência {competencia(t.competencia)}</span>}
            {t.gera_multa && <Selo classe="bg-red-50 text-red-600 ring-red-200">gera multa</Selo>}
          </span>
        }
        acoes={<LinkBotao href="/tarefas" variante="secundario">Voltar</LinkBotao>}
      />
      <Aviso erro={sp.erro} ok={sp.ok} />

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Cartao titulo="Datas">
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              {[
                ["Aparece no painel", data(t.data_acao)],
                ["Meta interna", data(t.data_meta)],
                ["Vencimento", data(t.data_vencimento)],
                ["Conclusão", t.data_conclusao ? dataHora(t.data_conclusao) : "—"],
              ].map(([r, v]) => (
                <div key={r}>
                  <dt className="text-xs text-slate-500">{r}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {obr?.descricao && <p className="mt-4 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{obr.descricao}</p>}
            {t.descricao && <p className="mt-4 whitespace-pre-line text-sm text-slate-700">{t.descricao}</p>}
            {t.justificativa_dispensa && (
              <p className="mt-4 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-600">Dispensada: {t.justificativa_dispensa}</p>
            )}
          </Cartao>

          <Cartao titulo={`Checklist${pendentesObrig ? ` — ${pendentesObrig} obrigatória(s) pendente(s)` : ""}`}>
            {(atividades ?? []).length ? (
              <ul className="space-y-2">
                {(atividades ?? []).map((a) => (
                  <li key={a.id} className={`rounded-lg border p-3 ${a.feita ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200"}`}>
                    <form action={marcarAtividade.bind(null, id, a.id)} className="flex flex-wrap items-center gap-3">
                      <input type="hidden" name="feita" value={a.feita ? "0" : "1"} />
                      <button
                        disabled={!aberta}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${
                          a.feita ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white"
                        }`}
                        title={a.feita ? "Desmarcar" : "Marcar como feita"}
                      >
                        {a.feita ? "✓" : ""}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm ${a.feita ? "text-slate-500 line-through" : "text-slate-800"}`}>
                          {a.titulo}
                          {!a.obrigatoria && <span className="ml-1 text-xs text-slate-400">(opcional)</span>}
                        </p>
                        <p className="text-xs text-slate-400">
                          {TIPOS_ATIVIDADE[a.tipo] ?? a.tipo}
                          {a.feita && ` · ${um(a.feita_por_u)?.nome ?? ""} em ${dataHora(a.feita_em)}`}
                          {a.arquivo_path && anexoPorCaminho.get(a.arquivo_path) && (
                            <>
                              {" · "}
                              <a href={`/anexos/${anexoPorCaminho.get(a.arquivo_path)}`} target="_blank" className="text-indigo-600 hover:underline">
                                ver arquivo
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                      {TIPOS_COM_VALOR.has(a.tipo) && (
                        <input
                          name={a.tipo === "B" || a.tipo === "F" || a.tipo === "D" ? "valor_numero" : "valor_texto"}
                          defaultValue={a.tipo === "B" || a.tipo === "F" || a.tipo === "D" ? (a.valor_numero ?? "") : (a.valor_texto ?? "")}
                          placeholder={a.tipo === "D" || a.tipo === "F" ? "Valor R$" : "Valor"}
                          disabled={!aberta}
                          className="w-36 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                        />
                      )}
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-400">Esta tarefa não tem checklist.</p>
            )}
          </Cartao>

          <Cartao titulo={`Anexos (${anexos?.length ?? 0})`}>
            {(anexos ?? []).length > 0 && (
              <ul className="mb-4 divide-y divide-slate-100 text-sm">
                {(anexos ?? []).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <a href={`/anexos/${a.id}`} target="_blank" className="block truncate font-medium text-indigo-700 hover:underline">
                        {a.nome}
                      </a>
                      <p className="text-xs text-slate-400">
                        {tamanho(a.tamanho)} ·{" "}
                        {a.enviado_pelo_cliente ? (
                          <span className="font-medium text-emerald-700">enviado pelo cliente</span>
                        ) : (
                          (um(a.usuarios)?.nome ?? "—")
                        )}{" "}
                        · {dataHora(a.criado_em)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-3 text-xs">
                      <a href={`/anexos/${a.id}?baixar=1`} className="text-slate-600 hover:underline">Baixar</a>
                      <form action={removerAnexo.bind(null, id, a.id)}>
                        <button className="text-red-600 hover:underline">Remover</button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <EnviarAnexos tarefaId={id} atividades={atividadesArquivo.filter((a) => !a.feita).map((a) => ({ id: a.id, titulo: a.titulo }))} />
          </Cartao>

          <Cartao titulo="Histórico">
            <form action={comentar.bind(null, id)} className="mb-4 flex gap-2">
              <input
                name="texto"
                placeholder="Escreva um andamento…"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
              <Botao variante="secundario">Registrar</Botao>
            </form>
            <ol className="space-y-3 border-l border-slate-200 pl-4">
              {(andamentos ?? []).map((a) => (
                <li key={a.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-slate-300" />
                  <p className="text-sm text-slate-800">{a.texto}</p>
                  <p className="text-xs text-slate-400">
                    {um(a.usuarios)?.nome ?? "Sistema"} · {dataHora(a.criado_em)}
                  </p>
                </li>
              ))}
            </ol>
          </Cartao>
        </div>

        <div className="space-y-6">
          <Cartao titulo="Ações">
            <div className="space-y-3">
              {aberta && (
                <form action={concluir.bind(null, id)}>
                  <Botao className="w-full" disabled={pendentesObrig > 0}>
                    {t.exige_revisao ? "Concluir e enviar para revisão" : "Concluir tarefa"}
                  </Botao>
                  {pendentesObrig > 0 && (
                    <p className="mt-1 text-center text-xs text-slate-400">Finalize o checklist obrigatório primeiro.</p>
                  )}
                </form>
              )}
              {t.estado === "concluida" && (
                <form action={finalizar.bind(null, id)}>
                  <Botao className="w-full">Aprovar revisão e finalizar</Botao>
                </form>
              )}
              {!aberta && (
                <form action={reabrir.bind(null, id)}>
                  <Botao variante="secundario" className="w-full">Reabrir</Botao>
                </form>
              )}
              {cli && (
                <form action={alternarPublicacao.bind(null, id, !t.publicada_no_portal)}>
                  <Botao variante="secundario" className="w-full">
                    {t.publicada_no_portal ? "✓ No portal do cliente — remover" : "Publicar no portal do cliente"}
                  </Botao>
                </form>
              )}
              <p className="text-xs text-slate-500">
                Criada por {um(t.criador)?.nome ?? "sistema"}
                {um(t.concluidor)?.nome && ` · concluída por ${um(t.concluidor)?.nome}`}
                {um(t.finalizador)?.nome && ` · finalizada por ${um(t.finalizador)?.nome}`}
              </p>
            </div>
          </Cartao>

          {eu.admin && <EditarTarefa t={t} />}

          <Cartao titulo="Responsável e pendência">
            <form action={salvarDetalhes.bind(null, id)} className="space-y-3">
              <Selecao
                rotulo="Responsável"
                name="responsavel_id"
                vazio="— sem responsável —"
                defaultValue={t.responsavel_id ?? ""}
                opcoes={(usuarios ?? []).map((u) => [u.id, u.nome] as [string, string])}
              />
              {t.tipo === "solicitacao" && (
                <Selecao rotulo="Status" name="status_solicitacao" opcoes={STATUS_SOLICITACAO} defaultValue={t.status_solicitacao ?? "solicitado"} />
              )}
              <Campo rotulo="Pendência" name="pendencia" defaultValue={t.pendencia ?? ""} placeholder="Ex.: aguardando extrato do cliente" />
              <Botao variante="secundario" className="w-full">Salvar</Botao>
            </form>
          </Cartao>

          {aberta && (
            <>
              <Cartao titulo="Prorrogar">
                <form action={prorrogar.bind(null, id)} className="space-y-3">
                  <Campo rotulo="Novo vencimento" name="novo_vencimento" type="date" required />
                  <Campo rotulo="Motivo" name="motivo" />
                  <Botao variante="secundario" className="w-full">Prorrogar</Botao>
                </form>
              </Cartao>
              {t.tipo === "obrigacao" && (
                <Cartao titulo="Dispensar">
                  <form action={dispensar.bind(null, id)} className="space-y-3">
                    <AreaTexto rotulo="Justificativa" name="justificativa" required placeholder="Ex.: sem movimento no mês" />
                    <Botao variante="perigo" className="w-full">Dispensar obrigação</Botao>
                  </form>
                </Cartao>
              )}
            </>
          )}

          <Cartao titulo={`Horas${totalMin ? ` — ${horas(totalMin)}` : ""}`}>
            {(apontamentos ?? []).length > 0 && (
              <ul className="mb-3 divide-y divide-slate-100 text-sm">
                {(apontamentos ?? []).map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-2 py-1.5">
                    <div className="min-w-0">
                      <span className="font-medium tabular-nums">{horas(a.minutos)}</span>
                      <span className="text-slate-500"> · {um(a.usuarios)?.nome} · {data(a.data)}</span>
                      {(um(a.categorias_tempo)?.nome || a.descricao) && (
                        <p className="truncate text-xs text-slate-400">
                          {[um(a.categorias_tempo)?.nome, a.descricao].filter(Boolean).join(" — ")}
                        </p>
                      )}
                    </div>
                    {a.usuario_id === eu.id && (
                      <form action={removerApontamento.bind(null, id, a.id)}>
                        <button className="text-xs text-slate-400 hover:text-red-600">✕</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <form action={registrarHoras.bind(null, id)} className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Tempo" name="duracao" placeholder="1:30" required />
                <Campo rotulo="Data" name="data" type="date" defaultValue={hoje} />
              </div>
              <Selecao
                rotulo="Categoria"
                name="categoria_id"
                vazio="—"
                opcoes={(categoriasTempo ?? []).map((c) => [c.id, c.nome] as [string, string])}
              />
              <Campo rotulo="Descrição" name="descricao" />
              <Botao variante="secundario" className="w-full">Lançar horas</Botao>
            </form>
          </Cartao>

          {cli && (
            <CartaoPedidos
              clienteId={cli.id}
              tarefaId={id}
              voltar={`/tarefas/${id}`}
              tituloPadrao={`Documentos para: ${t.assunto}${t.competencia ? ` (${competencia(t.competencia)})` : ""}`}
            />
          )}

          {obr && (
            <p className="text-xs text-slate-400">
              Modelo: <Link href={`/obrigacoes/${obr.id}`} className="hover:underline">{obr.nome}</Link> ({FREQUENCIAS[obr.frequencia]})
            </p>
          )}
        </div>
      </div>
    </>
  );
}
