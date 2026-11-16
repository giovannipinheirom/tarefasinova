import { createClient } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/sessao";
import { gerarPlanilhaPerfil } from "@/lib/perfil-planilha";

export const dynamic = "force-dynamic";

/** Baixa a planilha de perfil das empresas (já preenchida com o perfil atual). */
export async function GET(request: Request) {
  const eu = await usuarioAtual();
  if (!eu?.admin) return new Response("Apenas administradores.", { status: 403 });
  const todos = new URL(request.url).searchParams.get("todos") === "1";
  const supabase = await createClient();
  const arquivo = await gerarPlanilhaPerfil(supabase, !todos);
  const hoje = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(arquivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="perfil-empresas-${hoje}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
