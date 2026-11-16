import "server-only";
import { createClient as criarCliente } from "@supabase/supabase-js";

/** O que falta configurar na Vercel para o resumo funcionar. */
export function faltandoResumo(): string[] {
  return ["SUPABASE_SECRET_KEY", "RESEND_API_KEY", "CRON_SECRET"].filter((k) => !process.env[k]);
}

function servidor() {
  return criarCliente(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type Pessoa = {
  usuario_id: string;
  nome: string;
  email: string;
  atrasadas: number;
  hoje: number;
  semana: number;
  pendencias: number;
  livres: number;
  itens: { assunto: string; empresa: string | null; venc: string; pendencia: string | null }[];
};

type Ritmo = {
  departamento: string;
  supervisor: string | null;
  supervisor_email: string | null;
  total: number;
  feitas: number;
  pct: number | null;
  total_ant: number;
  pct_ant: number | null;
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const hojeISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

async function enviarEmail(para: string, assunto: string, html: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESUMO_REMETENTE || "Rotina do Escritório <onboarding@resend.dev>",
      to: [para],
      subject: assunto,
      html,
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

function htmlResumo(p: Pessoa, url: string) {
  const hoje = hojeISO();
  const linhas = p.itens
    .map((i) => {
      const cor = i.venc < hoje ? "#dc2626" : i.venc === hoje ? "#d97706" : "#475569";
      return `<tr>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;color:${cor};white-space:nowrap">${dataBR(i.venc)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9">${esc(i.assunto)}${i.pendencia ? ` <span style="color:#b45309">· aguardando: ${esc(i.pendencia)}</span>` : ""}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;color:#64748b">${esc(i.empresa ?? "")}</td>
      </tr>`;
    })
    .join("");
  const card = (n: number, r: string, cor: string) =>
    `<td style="padding:10px 14px;background:#f8fafc;border-radius:10px;text-align:center"><div style="font-size:22px;font-weight:700;color:${cor}">${n}</div><div style="font-size:12px;color:#64748b">${r}</div></td>`;
  return `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:640px;margin:auto;color:#0f172a">
    <h2 style="margin:0 0 4px">Bom dia, ${esc(p.nome.split(" ")[0])}!</h2>
    <p style="margin:0 0 16px;color:#64748b">Seu dia em ${dataBR(hoje)}:</p>
    <table cellspacing="6" style="margin-bottom:16px"><tr>
      ${card(p.atrasadas, "atrasadas", "#dc2626")}${card(p.hoje, "vencem hoje", "#d97706")}${card(p.semana, "próx. 7 dias", "#4f46e5")}${card(p.pendencias, "aguardando cliente", "#b45309")}
    </tr></table>
    ${linhas ? `<table style="width:100%;border-collapse:collapse;font-size:14px">${linhas}</table>` : ""}
    ${p.livres ? `<p style="margin-top:16px;font-size:14px">Há <b>${p.livres}</b> tarefa(s) sem responsável no seu departamento vencendo em até 7 dias.</p>` : ""}
    <p style="margin-top:20px"><a href="${url}/meu-dia" style="background:#4f46e5;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Abrir Meu dia</a></p>
  </div>`;
}

function htmlAlerta(lista: Ritmo[], url: string) {
  const linhas = lista
    .map(
      (r) =>
        `<li style="margin-bottom:6px"><b>${esc(r.departamento)}</b>: ${r.pct ?? 0}% do mês feito (${r.feitas}/${r.total}) — no mesmo dia do mês passado estava em ${r.pct_ant}%.</li>`,
    )
    .join("");
  return `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:640px;margin:auto;color:#0f172a">
    <h2 style="margin:0 0 8px">Fechamento abaixo do ritmo</h2>
    <ul style="padding-left:18px">${linhas}</ul>
    <p><a href="${url}/fechamento" style="color:#4f46e5">Ver o fechamento do mês</a></p>
  </div>`;
}

/** Envia os resumos (e os alertas de ritmo, quando `alertas`). Com `usuarioId`, só para essa pessoa. */
export async function enviarResumos({ usuarioId, alertas = true }: { usuarioId?: string; alertas?: boolean } = {}) {
  const sb = servidor();
  const { data: cfg } = await sb.from("configuracoes").select("url_publica").eq("id", 1).maybeSingle();
  const url = (cfg?.url_publica as string | null) || "https://tarefasinova.vercel.app";

  const { data: pessoas, error } = await sb.rpc("resumo_diario", { p_usuario: usuarioId ?? null });
  if (error) throw new Error(error.message);

  let enviados = 0;
  const erros: string[] = [];
  for (const p of (pessoas ?? []) as Pessoa[]) {
    if (!p.atrasadas && !p.hoje && !p.semana && !p.pendencias) continue;
    try {
      await enviarEmail(p.email, `Seu dia: ${p.atrasadas} atrasada(s), ${p.hoje} para hoje`, htmlResumo(p, url));
      enviados++;
    } catch (e) {
      erros.push(`${p.email}: ${(e as Error).message}`);
    }
  }

  let alertasEnviados = 0;
  if (alertas) {
    const { data: ritmo } = await sb.rpc("ritmo_departamentos");
    // abaixo do ritmo: 5 pontos ou mais atrás do mesmo dia do mês anterior
    const atrasados = ((ritmo ?? []) as Ritmo[]).filter((r) => r.pct_ant !== null && r.total > 0 && (r.pct ?? 0) < r.pct_ant - 5);
    const porGestor = new Map<string, Ritmo[]>();
    for (const r of atrasados) {
      if (!r.supervisor_email) continue;
      porGestor.set(r.supervisor_email, [...(porGestor.get(r.supervisor_email) ?? []), r]);
    }
    for (const [email, lista] of porGestor) {
      try {
        await enviarEmail(email, "Alerta: fechamento abaixo do ritmo", htmlAlerta(lista, url));
        alertasEnviados++;
      } catch (e) {
        erros.push(`${email}: ${(e as Error).message}`);
      }
    }
  }

  await sb.from("envios_resumo").insert({ enviados, alertas: alertasEnviados, erro: erros.join("\n").slice(0, 2000) || null });
  return { enviados, alertas: alertasEnviados, erros };
}
