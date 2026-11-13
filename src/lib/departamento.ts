import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/sessao";

export const COOKIE_DEPTO = "depto";

export type Depto = { id: string; nome: string };

/** Departamentos que o usuário pode ver: admin vê todos; os demais, os seus. */
export const departamentosDoUsuario = cache(async (): Promise<Depto[]> => {
  const u = await usuarioAtual();
  if (!u) return [];
  const supabase = await createClient();
  if (u.admin) {
    const { data } = await supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome");
    return data ?? [];
  }
  const { data } = await supabase
    .from("usuario_departamentos")
    .select("departamentos(id, nome, ativo)")
    .eq("usuario_id", u.id);
  return (data ?? [])
    .map((l) => (Array.isArray(l.departamentos) ? l.departamentos[0] : l.departamentos) as (Depto & { ativo: boolean }) | null)
    .filter((d): d is Depto & { ativo: boolean } => !!d && d.ativo)
    .map(({ id, nome }) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
});

/**
 * Departamento escolhido no menu lateral.
 * - `id`: um departamento específico (sempre um dos permitidos)
 * - `ids`: lista para filtrar consultas (o escolhido, ou todos os permitidos)
 * - `todos`: true quando não há filtro (admin em "Todos")
 */
export const departamentoAtivo = cache(async () => {
  const [lista, jar, u] = await Promise.all([departamentosDoUsuario(), cookies(), usuarioAtual()]);
  const escolhido = jar.get(COOKIE_DEPTO)?.value;
  const valido = lista.find((d) => d.id === escolhido) ?? null;
  return {
    id: valido?.id ?? null,
    nome: valido?.nome ?? null,
    ids: valido ? [valido.id] : lista.map((d) => d.id),
    todos: !valido && !!u?.admin,
    lista,
  };
});

const NENHUM = "00000000-0000-0000-0000-000000000000";

/** Lista de departamentos para filtrar consultas, ou null quando não há filtro (admin em "Todos"). */
export function idsDepartamento(d: { todos: boolean; ids: string[] }): string[] | null {
  return d.todos ? null : d.ids.length ? d.ids : [NENHUM];
}
