/** Monta o link público do portal e as mensagens de envio. */
export function linkPortal(base: string, token: string) {
  return `${base.replace(/\/$/, "")}/portal/${token}`;
}

export function mensagemPedido(o: { escritorio: string; cliente: string; titulo: string; itens: string[]; link: string; expira?: string | null }) {
  const lista = o.itens.length ? `\n\nDocumentos:\n${o.itens.map((i) => `• ${i}`).join("\n")}` : "";
  const prazo = o.expira ? `\n\nPor favor, envie até ${o.expira.split("-").reverse().join("/")}.` : "";
  return `Olá, ${o.cliente}! Aqui é do ${o.escritorio}.\n\n${o.titulo}${lista}${prazo}\n\nEnvie os arquivos por este link seguro:\n${o.link}`;
}

export function linkWhatsApp(telefone: string | null | undefined, texto: string) {
  const n = (telefone ?? "").replace(/\D/g, "");
  const numero = n && !n.startsWith("55") && n.length <= 11 ? `55${n}` : n;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

export function linkEmail(email: string | null | undefined, assunto: string, texto: string) {
  return `mailto:${email ?? ""}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`;
}
