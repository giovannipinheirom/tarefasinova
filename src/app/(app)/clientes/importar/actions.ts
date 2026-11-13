"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { mensagemErro } from "@/lib/acao";
import { lerPlanilha, type ClienteImportado } from "@/lib/importar-clientes";

export type ResultadoImportacao = {
  etapa: "inicio" | "previa" | "concluido" | "erro";
  mensagem?: string;
  total?: number;
  colunas?: string[];
  amostra?: ClienteImportado[];
  avisos?: string[];
  gravados?: number;
};

export async function importarClientes(_: ResultadoImportacao, form: FormData): Promise<ResultadoImportacao> {
  await exigirAdmin();
  const arquivo = form.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { etapa: "erro", mensagem: "Escolha um arquivo." };
  if (arquivo.size > 3 * 1024 * 1024) return { etapa: "erro", mensagem: "Arquivo maior que 3 MB." };

  let lido;
  try {
    lido = await lerPlanilha(arquivo);
  } catch (e) {
    return { etapa: "erro", mensagem: e instanceof Error ? e.message : "Não foi possível ler a planilha." };
  }
  const { avisos, colunas } = lido;

  // remove duplicados dentro do arquivo (mesmo documento): fica a última linha
  const porChave = new Map<string, ClienteImportado>();
  const semDocumento: ClienteImportado[] = [];
  for (const c of lido.clientes) {
    if (!c.inscricao) semDocumento.push(c);
    else {
      const k = `${c.tipo_inscricao}:${c.inscricao}`;
      if (porChave.has(k)) avisos.push(`Documento ${c.inscricao} aparece mais de uma vez; usei a última linha.`);
      porChave.set(k, c);
    }
  }
  const clientes = [...porChave.values(), ...semDocumento];

  if (form.get("modo") !== "importar") {
    return { etapa: "previa", total: clientes.length, colunas, amostra: clientes.slice(0, 15), avisos: avisos.slice(0, 50) };
  }

  const supabase = await createClient();

  // "Status complementar" vem como nome: cria os que faltam e troca pelo id
  const nomesStatus = [...new Set(clientes.map((c) => c.status_complementar).filter((v): v is string => typeof v === "string"))];
  if (nomesStatus.length) {
    await supabase.from("status_complementares").upsert(nomesStatus.map((nome) => ({ nome })), { onConflict: "nome", ignoreDuplicates: true });
  }
  const { data: statusExistentes } = await supabase.from("status_complementares").select("id, nome");
  const idStatus = new Map((statusExistentes ?? []).map((s) => [s.nome, s.id]));
  for (const c of clientes) {
    if ("status_complementar" in c) {
      c.status_complementar_id = c.status_complementar ? (idStatus.get(String(c.status_complementar)) ?? null) : null;
      delete c.status_complementar;
    }
    c.origem = c.origem ?? "planilha";
  }

  let gravados = 0;
  const comDoc = [...porChave.values()];
  for (let i = 0; i < comDoc.length; i += 500) {
    const lote = comDoc.slice(i, i + 500);
    const { error } = await supabase.from("clientes").upsert(lote, { onConflict: "tipo_inscricao,inscricao" });
    if (error) return { etapa: "erro", mensagem: `Erro no lote ${i / 500 + 1}: ${mensagemErro(error)}`, gravados };
    gravados += lote.length;
  }
  if (semDocumento.length) {
    const { error } = await supabase.from("clientes").insert(semDocumento);
    if (error) return { etapa: "erro", mensagem: `Erro nos clientes sem documento: ${mensagemErro(error)}`, gravados };
    gravados += semDocumento.length;
  }
  revalidatePath("/clientes");
  return {
    etapa: "concluido",
    gravados,
    avisos: avisos.slice(0, 50),
    mensagem: `${gravados} cliente(s) importado(s). Clientes com o mesmo CNPJ/CPF foram atualizados.`,
  };
}
