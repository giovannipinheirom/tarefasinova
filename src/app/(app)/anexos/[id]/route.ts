import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Baixa um anexo: confere a permissão (RLS) e redireciona para um link temporário. */
export async function GET(request: Request, ctx: RouteContext<"/anexos/[id]">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: anexo } = await supabase.from("anexos").select("nome, storage_path").eq("id", id).maybeSingle();
  if (!anexo) return new NextResponse("Arquivo não encontrado.", { status: 404 });

  const baixar = new URL(request.url).searchParams.get("baixar") === "1";
  const { data, error } = await supabase.storage
    .from("anexos")
    .createSignedUrl(anexo.storage_path, 60, baixar ? { download: anexo.nome } : undefined);
  if (error || !data) return new NextResponse("Não foi possível abrir o arquivo.", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
