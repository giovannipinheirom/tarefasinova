import { redirect } from "next/navigation";
import { MenuLateral } from "@/components/menu-lateral";
import { exigirUsuario } from "@/lib/sessao";
import { sair } from "@/app/login/actions";
import { departamentoAtivo } from "@/lib/departamento";
import { SeletorDepartamento } from "@/components/seletor-departamento";
import { BuscaGlobal } from "@/components/busca-global";
import { AlternarTema } from "@/components/alternar-tema";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const u = await exigirUsuario();
  if (u.trocar_senha) redirect("/trocar-senha");

  if (!u.ativo) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-md rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <p className="font-semibold">Acesso aguardando liberação</p>
          <p className="mt-2">
            Olá, {u.nome}. Sua conta foi criada, mas um administrador precisa liberar o acesso em Equipe.
          </p>
          <form action={sair} className="mt-4">
            <button className="text-amber-800 underline">Sair</button>
          </form>
        </div>
      </main>
    );
  }

  const depto = await departamentoAtivo();

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex flex-col border-b border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-4 pb-3 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/simbolo-inova.png" alt="" width={32} height={32} className="h-8 w-8" />
          <span className="text-sm font-semibold">
            <span className="text-[#5a6bb2]">Tarefas</span> <span className="text-[#8e2381]">Inova</span>
          </span>
        </div>
        <div className="space-y-2.5 px-3 pb-3">
          <BuscaGlobal />
          <SeletorDepartamento lista={depto.lista} atual={depto.id} admin={u.admin} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <MenuLateral admin={u.admin} />
        </div>
        <div className="hidden border-t border-slate-100 px-4 py-3 text-xs text-slate-500 md:block">
          <p className="truncate font-medium text-slate-700">{u.nome}</p>
          <p className="truncate">{u.admin ? "Administrador" : "Equipe"}</p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <form action={sair}>
              <button className="text-indigo-600 hover:underline">Sair</button>
            </form>
            <AlternarTema />
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}
