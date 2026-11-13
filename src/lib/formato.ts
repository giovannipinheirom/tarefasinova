export function data(d: string | null | undefined): string {
  if (!d) return "—";
  const [a, m, dia] = d.slice(0, 10).split("-");
  return `${dia}/${m}/${a}`;
}

export function competencia(d: string | null | undefined): string {
  if (!d) return "—";
  const [a, m] = d.slice(0, 7).split("-");
  return `${m}/${a}`;
}

export function dataHora(d: string | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function moeda(v: number | null | undefined): string {
  if (v == null) return "—";
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function documento(tipo: string, inscricao: string | null): string {
  if (!inscricao) return "—";
  const n = inscricao.replace(/\D/g, "");
  if (tipo === "CNPJ" && n.length === 14)
    return n.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  if (tipo === "CPF" && n.length === 11)
    return n.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  return inscricao;
}

/** Converte "" em null e textos de formulário em valores. */
export function texto(f: FormData, nome: string): string | null {
  const v = f.get(nome);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}

export function numero(f: FormData, nome: string): number | null {
  const t = texto(f, nome);
  if (t == null) return null;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function marcado(f: FormData, nome: string): boolean {
  return f.get(nome) === "on";
}

export function hojeISO(): string {
  const d = new Date();
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

/** Relações do Supabase sem tipos gerados chegam como objeto ou lista; devolve o primeiro. */
export function um<T>(x: T | T[] | null | undefined): T | null {
  if (x == null) return null;
  return Array.isArray(x) ? (x[0] ?? null) : x;
}

/** Soma dias corridos a uma data AAAA-MM-DD. */
export function somarDias(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const x = new Date(Date.UTC(a, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}
