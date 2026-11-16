"use server";

import { createClient } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/sessao";

export type ResultadoBusca = { tipo: "empresa" | "tarefa" | "obrigacao"; id: string; titulo: string; detalhe: string; href: string };

const um = <T,>(x: T | T[] | null | undefined): T | null => (x == null ? null : Array.isArray(x) ? (x[0] ?? null) : x);

export async function buscarTudo(termo: string): Promise<ResultadoBusca[]> {
  const u = await usuarioAtual();
  const q = termo.trim().replace(/[%,()]/g, " ");
  if (!u?.ativo || q.length < 2) return [];
  const supabase = await createClient();
  const dig = q.replace(/\D/g, "");
  const [cli, tar, obr] = await Promise.all([
    supabase
      .from("clientes")
      .select("id, apelido, razao_social, inscricao, regime_tributario")
      .or([`apelido.ilike.%${q}%`, `razao_social.ilike.%${q}%`, `codigo_sistema.ilike.%${q}%`, dig.length >= 3 ? `inscricao.ilike.%${dig}%` : null].filter(Boolean).join(","))
      .limit(6),
    supabase
      .from("tarefas")
      .select("id, assunto, data_vencimento, estado, clientes(apelido, razao_social)")
      .ilike("assunto", `%${q}%`)
      .in("estado", ["aberta", "concluida"])
      .order("data_vencimento")
      .limit(6),
    supabase.from("obrigacoes").select("id, nome, departamentos(nome)").ilike("nome", `%${q}%`).eq("ativa", true).limit(5),
  ]);
  const res: ResultadoBusca[] = [];
  for (const c of cli.data ?? [])
    res.push({ tipo: "empresa", id: c.id, titulo: c.apelido || c.razao_social, detalhe: c.inscricao ?? "", href: `/empresas/${c.id}` });
  for (const t of tar.data ?? []) {
    const c = um(t.clientes);
    res.push({
      tipo: "tarefa",
      id: t.id,
      titulo: t.assunto,
      detalhe: `${c?.apelido || c?.razao_social || ""}${t.data_vencimento ? ` · vence ${t.data_vencimento.split("-").reverse().join("/")}` : ""}`,
      href: `/tarefas/${t.id}`,
    });
  }
  for (const o of obr.data ?? [])
    res.push({ tipo: "obrigacao", id: o.id, titulo: o.nome, detalhe: um(o.departamentos)?.nome ?? "", href: `/obrigacoes/${o.id}` });
  return res;
}
