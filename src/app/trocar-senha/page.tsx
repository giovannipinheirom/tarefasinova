import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/sessao";
import { Aviso, Botao, Campo } from "@/components/ui";
import { sair } from "@/app/login/actions";
import { trocarSenha } from "./actions";

export const metadata = { title: "Criar sua senha" };

export default async function TrocarSenhaPage({ searchParams }: PageProps<"/trocar-senha">) {
  const sp = await searchParams;
  const u = await exigirUsuario();
  if (!u.trocar_senha) redirect("/meu-dia");

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/simbolo-inova.png" alt="" width={48} height={48} className="mx-auto mb-3 h-12 w-12" />
          <h1 className="text-lg font-semibold">Olá, {u.nome.split(" ")[0]}! Crie sua senha</h1>
          <p className="text-sm text-slate-500">
            Você entrou com uma senha provisória ({u.email}). Escolha uma senha só sua para continuar.
          </p>
        </div>
        <Aviso erro={sp.erro} />
        <form action={trocarSenha} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <Campo rotulo="Nova senha" name="senha" type="password" required minLength={8} autoComplete="new-password" dica="Pelo menos 8 caracteres." />
          <Campo rotulo="Repita a nova senha" name="repetir" type="password" required minLength={8} autoComplete="new-password" />
          <Botao className="w-full">Salvar e entrar</Botao>
        </form>
        <form action={sair} className="mt-4 text-center">
          <button className="text-sm text-slate-500 hover:underline">Sair</button>
        </form>
      </div>
    </main>
  );
}
