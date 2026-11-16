import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type UsuarioAtual = {
  id: string;
  nome: string;
  email: string;
  admin: boolean;
  ativo: boolean;
  trocar_senha: boolean;
};

/** Usuário logado (uma consulta por requisição). */
export const usuarioAtual = cache(async (): Promise<UsuarioAtual | null> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const id = claims?.claims?.sub;
  if (!id) return null;
  const { data } = await supabase
    .from("usuarios")
    .select("id, nome, email, admin, ativo, trocar_senha")
    .eq("id", id)
    .maybeSingle();
  return data;
});

export async function exigirUsuario(): Promise<UsuarioAtual> {
  const u = await usuarioAtual();
  if (!u) redirect("/login");
  return u;
}

export async function exigirAdmin(): Promise<UsuarioAtual> {
  const u = await exigirUsuario();
  if (!u.admin) throw new Error("Apenas administradores podem fazer isso.");
  return u;
}
