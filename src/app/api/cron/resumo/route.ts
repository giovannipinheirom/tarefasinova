import { enviarResumos, faltandoResumo } from "@/lib/resumo";

export const dynamic = "force-dynamic";

// Chamado pelo Cron da Vercel (vercel.json) às 11h UTC = 8h em Brasília, de segunda a sexta.
// A Vercel envia "Authorization: Bearer <CRON_SECRET>".
export async function GET(request: Request) {
  const falta = faltandoResumo();
  if (falta.length) return Response.json({ ok: false, erro: `Faltam variáveis: ${falta.join(", ")}` }, { status: 500 });
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ ok: false, erro: "não autorizado" }, { status: 401 });
  }
  try {
    return Response.json({ ok: true, ...(await enviarResumos()) });
  } catch (e) {
    return Response.json({ ok: false, erro: (e as Error).message }, { status: 500 });
  }
}
