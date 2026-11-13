import { redirect } from "next/navigation";

/** Volta para a página com uma mensagem de erro (exibida pelo componente <Aviso>). */
export function falha(caminho: string, mensagem: string): never {
  const sep = caminho.includes("?") ? "&" : "?";
  redirect(`${caminho}${sep}erro=${encodeURIComponent(mensagem)}`);
}

export function sucesso(caminho: string, mensagem: string): never {
  const sep = caminho.includes("?") ? "&" : "?";
  redirect(`${caminho}${sep}ok=${encodeURIComponent(mensagem)}`);
}

/** Traduz erros comuns do Postgres/Supabase para algo legível. */
export function mensagemErro(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return "Erro desconhecido.";
  if (e.code === "23505") return "Já existe um registro com esses dados.";
  if (e.code === "42501") return "Você não tem permissão para fazer isso.";
  if (e.code === "23503") return "Este registro está em uso e não pode ser removido.";
  return e.message ?? "Erro desconhecido.";
}
