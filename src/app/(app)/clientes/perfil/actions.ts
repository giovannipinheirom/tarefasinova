"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/sessao";
import { aplicarPlanilhaPerfil, type ResultadoPerfil } from "@/lib/perfil-planilha";

export type EstadoPerfil = { erro?: string; resultado?: ResultadoPerfil };

export async function enviarPlanilhaPerfil(_: EstadoPerfil, form: FormData): Promise<EstadoPerfil> {
  await exigirAdmin();
  const arquivo = form.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha a planilha (.xlsx)." };
  if (arquivo.size > 3 * 1024 * 1024) return { erro: "Arquivo maior que 3 MB." };
  if (!/\.xlsx$/i.test(arquivo.name)) return { erro: "Envie o arquivo .xlsx (salve a planilha no formato do Excel)." };
  try {
    const supabase = await createClient();
    const resultado = await aplicarPlanilhaPerfil(supabase, arquivo, form.get("regras") === "on");
    revalidatePath("/clientes");
    revalidatePath("/carteiras");
    return { resultado };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Não foi possível ler a planilha." };
  }
}
