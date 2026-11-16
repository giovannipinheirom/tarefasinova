/** Cor fixa por departamento (selo, barra e ponto), para reconhecer de relance. */
type Cor = { selo: string; barra: string; ponto: string; texto: string };

const PALETA: Record<string, Cor> = {
  fiscal: { selo: "bg-sky-50 text-sky-700 ring-sky-200", barra: "bg-sky-500", ponto: "bg-sky-500", texto: "text-sky-700" },
  "pessoal (folha)": { selo: "bg-amber-50 text-amber-800 ring-amber-200", barra: "bg-amber-500", ponto: "bg-amber-500", texto: "text-amber-700" },
  contábil: { selo: "bg-emerald-50 text-emerald-700 ring-emerald-200", barra: "bg-emerald-500", ponto: "bg-emerald-500", texto: "text-emerald-700" },
  financeiro: { selo: "bg-rose-50 text-rose-700 ring-rose-200", barra: "bg-rose-500", ponto: "bg-rose-500", texto: "text-rose-700" },
  societário: { selo: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200", barra: "bg-fuchsia-500", ponto: "bg-fuchsia-500", texto: "text-fuchsia-700" },
  conciliações: { selo: "bg-teal-50 text-teal-700 ring-teal-200", barra: "bg-teal-500", ponto: "bg-teal-500", texto: "text-teal-700" },
  "contas a pagar": { selo: "bg-orange-50 text-orange-700 ring-orange-200", barra: "bg-orange-500", ponto: "bg-orange-500", texto: "text-orange-700" },
  "contas a receber": { selo: "bg-lime-50 text-lime-800 ring-lime-200", barra: "bg-lime-500", ponto: "bg-lime-500", texto: "text-lime-700" },
  "bpo financeiro": { selo: "bg-violet-50 text-violet-700 ring-violet-200", barra: "bg-violet-500", ponto: "bg-violet-500", texto: "text-violet-700" },
};
const PADRAO: Cor = { selo: "bg-slate-100 text-slate-700 ring-slate-200", barra: "bg-indigo-500", ponto: "bg-slate-400", texto: "text-slate-700" };

export function corDepartamento(nome: string | null | undefined): Cor {
  return (nome && PALETA[nome.toLowerCase()]) || PADRAO;
}
