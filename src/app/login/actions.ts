"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { texto } from "@/lib/formato";

export async function entrar(form: FormData) {
  const email = texto(form, "email");
  const senha = texto(form, "senha");
  if (!email || !senha) redirect("/login?erro=" + encodeURIComponent("Informe e-mail e senha."));
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error) redirect("/login?erro=" + encodeURIComponent("E-mail ou senha inválidos."));
  redirect("/meu-dia");
}

export async function criarConta(form: FormData) {
  const nome = texto(form, "nome");
  const email = texto(form, "email");
  const senha = texto(form, "senha");
  if (!nome || !email || !senha || senha.length < 8)
    redirect("/login?modo=cadastro&erro=" + encodeURIComponent("Preencha tudo; a senha precisa de 8+ caracteres."));
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({ email, password: senha, options: { data: { nome } } });
  if (error) redirect("/login?modo=cadastro&erro=" + encodeURIComponent(error.message));
  redirect(
    "/login?ok=" +
      encodeURIComponent("Conta criada. Confirme o e-mail (se solicitado) e aguarde um administrador liberar o acesso."),
  );
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
