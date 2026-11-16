"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { texto } from "@/lib/formato";

const erro = (m: string) => redirect(`/trocar-senha?erro=${encodeURIComponent(m)}`);

/** Primeiro acesso: troca a senha provisória definida pelo administrador. */
export async function trocarSenha(form: FormData) {
  const nova = texto(form, "senha") ?? "";
  const repetir = texto(form, "repetir") ?? "";
  if (nova.length < 8) erro("A nova senha precisa ter pelo menos 8 caracteres.");
  if (nova !== repetir) erro("As duas senhas não são iguais.");
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: nova });
  if (error) {
    erro(/different|same/i.test(error.message) ? "Escolha uma senha diferente da provisória." : error.message);
  }
  await supabase.rpc("concluir_troca_senha");
  redirect(`/meu-dia`);
}
