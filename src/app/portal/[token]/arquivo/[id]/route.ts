import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Download de um documento publicado, conferindo o token do portal. */
export async function GET(_: Request, ctx: RouteContext<"/portal/[token]/arquivo/[id]">) {
  const { token, id } = await ctx.params;
  const supabase = await createClient();
  const { data: caminho } = await supabase.rpc("portal_caminho_anexo", { p_token: token, p_anexo: id });
  if (!caminho) return new NextResponse("Arquivo indisponível.", { status: 404 });
  const nome = String(caminho).split("/").pop()?.replace(/^[0-9a-f-]{36}-/, "") ?? "arquivo";
  const { data, error } = await supabase.storage.from("anexos").createSignedUrl(String(caminho), 60, { download: nome });
  if (error || !data) return new NextResponse("Não foi possível abrir o arquivo.", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
