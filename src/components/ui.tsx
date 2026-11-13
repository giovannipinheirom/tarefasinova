import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function Cabecalho({
  titulo,
  subtitulo,
  acoes,
}: {
  titulo: string;
  subtitulo?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">{titulo}</h1>
        {subtitulo && <p className="mt-1 text-sm text-slate-500">{subtitulo}</p>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

export function Cartao({ titulo, children, acoes }: { titulo?: string; children: ReactNode; acoes?: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      {titulo && (
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800">{titulo}</h2>
          {acoes}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

const estiloBotao = {
  primario: "bg-indigo-600 text-white hover:bg-indigo-700",
  secundario: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
  perigo: "bg-red-600 text-white hover:bg-red-700",
  fantasma: "text-slate-600 hover:bg-slate-100",
};
type Variante = keyof typeof estiloBotao;

export function classeBotao(v: Variante = "primario") {
  return `inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition disabled:opacity-50 ${estiloBotao[v]}`;
}

export function Botao({ variante = "primario", className = "", ...p }: ComponentProps<"button"> & { variante?: Variante }) {
  return <button className={`${classeBotao(variante)} ${className}`} {...p} />;
}

export function LinkBotao({ variante = "primario", className = "", ...p }: ComponentProps<typeof Link> & { variante?: Variante }) {
  return <Link className={`${classeBotao(variante)} ${className}`} {...p} />;
}

const classeInput =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";

export function Campo({
  rotulo,
  dica,
  className = "",
  ...p
}: ComponentProps<"input"> & { rotulo: string; dica?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-slate-600">{rotulo}</span>
      <input className={classeInput} {...p} />
      {dica && <span className="mt-1 block text-xs text-slate-400">{dica}</span>}
    </label>
  );
}

export function AreaTexto({ rotulo, className = "", ...p }: ComponentProps<"textarea"> & { rotulo: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-slate-600">{rotulo}</span>
      <textarea className={classeInput} rows={3} {...p} />
    </label>
  );
}

export function Selecao({
  rotulo,
  opcoes,
  vazio,
  className = "",
  ...p
}: ComponentProps<"select"> & {
  rotulo: string;
  opcoes: Record<string, string> | [string, string][];
  vazio?: string;
}) {
  const lista = Array.isArray(opcoes) ? opcoes : Object.entries(opcoes);
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-slate-600">{rotulo}</span>
      <select className={classeInput} {...p}>
        {vazio !== undefined && <option value="">{vazio}</option>}
        {lista.map(([v, r]) => (
          <option key={v} value={v}>
            {r}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Marcador({ rotulo, ...p }: ComponentProps<"input"> & { rotulo: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-indigo-600" {...p} />
      {rotulo}
    </label>
  );
}

export function Selo({ children, classe = "bg-slate-100 text-slate-700 ring-slate-200" }: { children: ReactNode; classe?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${classe}`}>
      {children}
    </span>
  );
}

export function Tabela({ cabecalhos, children }: { cabecalhos: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50">
          <tr>
            {cabecalhos.map((c, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Celula({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`whitespace-nowrap px-3 py-2.5 text-slate-700 ${className}`}>{children}</td>;
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</p>;
}

export function Aviso({ erro, ok }: { erro?: string | string[]; ok?: string | string[] }) {
  const e = Array.isArray(erro) ? erro[0] : erro;
  const o = Array.isArray(ok) ? ok[0] : ok;
  if (!e && !o) return null;
  return (
    <div
      className={`mb-4 rounded-lg px-4 py-3 text-sm ${
        e ? "border border-red-200 bg-red-50 text-red-700" : "border border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {e ?? o}
    </div>
  );
}
