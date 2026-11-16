import { Aviso, Botao, Campo } from "@/components/ui";
import { criarConta, entrar } from "./actions";
import Link from "next/link";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const cadastro = sp.modo === "cadastro";
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-inova-recortado.png" alt="Inova com Valor" width={552} height={292} className="logo-claro mx-auto mb-4 h-24 w-auto" />
          <h1 className="text-lg font-semibold">Tarefas Inova</h1>
          <p className="text-sm text-slate-500">{cadastro ? "Criar conta da equipe" : "Entre com sua conta"}</p>
        </div>
        <Aviso erro={sp.erro} ok={sp.ok} />
        <form action={cadastro ? criarConta : entrar} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          {cadastro && <Campo rotulo="Nome" name="nome" required autoComplete="name" />}
          <Campo rotulo="E-mail" name="email" type="email" required autoComplete="email" />
          <Campo
            rotulo="Senha"
            name="senha"
            type="password"
            required
            minLength={cadastro ? 8 : undefined}
            autoComplete={cadastro ? "new-password" : "current-password"}
          />
          <Botao className="w-full">{cadastro ? "Criar conta" : "Entrar"}</Botao>
        </form>
        <p className="mt-4 text-center text-sm text-slate-500">
          {cadastro ? (
            <Link href="/login" className="text-indigo-600 hover:underline">Já tenho conta</Link>
          ) : (
            <Link href="/login?modo=cadastro" className="text-indigo-600 hover:underline">Criar conta da equipe</Link>
          )}
        </p>
      </div>
    </main>
  );
}
