"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import Link from "next/link";
import { importarClientes, type ResultadoImportacao } from "./actions";

const ROTULOS: Record<string, string> = {
  razao_social: "Razão social",
  inscricao: "Documento",
  tipo_inscricao: "Tipo",
  apelido: "Apelido",
  regime_tributario: "Regime",
  status: "Status",
  cidade: "Cidade",
  uf: "UF",
  honorario: "Honorário",
};

export function FormImportar() {
  const [estado, acao, pendente] = useActionState<ResultadoImportacao, FormData>(importarClientes, { etapa: "inicio" });
  const colunasAmostra = Object.keys(ROTULOS).filter((c) => estado.amostra?.some((l) => l[c] != null));

  // Envio manual: a form action do React limparia o arquivo escolhido entre "conferir" e "importar".
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const botao = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const dados = new FormData(e.currentTarget);
    dados.set("modo", botao?.value ?? "previa");
    startTransition(() => acao(dados));
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <input
          type="file"
          name="arquivo"
          accept=".xlsx,.csv"
          required
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-indigo-700 hover:file:bg-indigo-100"
        />
        <p className="mt-2 text-xs text-slate-500">
          Excel (.xlsx) ou CSV. Aceita a exportação de clientes do G-Click ou o{" "}
          <a href="/modelo-clientes.csv" className="text-indigo-600 hover:underline">modelo</a>. Clientes com o mesmo
          CNPJ/CPF são atualizados, não duplicados.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="submit"
            value="previa"
            disabled={pendente}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {pendente ? "Lendo…" : "1. Conferir planilha"}
          </button>
          <button
            type="submit"
            value="importar"
            disabled={pendente || estado.etapa !== "previa"}
            className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            title={estado.etapa !== "previa" ? "Confira a planilha primeiro" : undefined}
          >
            2. Importar {estado.etapa === "previa" ? `${estado.total} cliente(s)` : ""}
          </button>
        </div>
      </div>

      {estado.etapa === "erro" && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{estado.mensagem}</div>
      )}
      {estado.etapa === "concluido" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {estado.mensagem} <Link href="/clientes" className="font-medium underline">Ver clientes</Link>
        </div>
      )}

      {estado.etapa === "previa" && (
        <div className="space-y-3">
          <p className="text-sm text-slate-700">
            <strong>{estado.total}</strong> cliente(s) encontrados. Colunas reconhecidas:{" "}
            <span className="text-slate-500">{estado.colunas?.join(", ")}</span>
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-left text-slate-500">
                <tr>{colunasAmostra.map((c) => <th key={c} className="px-3 py-2 font-semibold">{ROTULOS[c]}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {estado.amostra?.map((l, i) => (
                  <tr key={i}>
                    {colunasAmostra.map((c) => <td key={c} className="whitespace-nowrap px-3 py-1.5">{l[c] ?? "—"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {estado.total! > 15 && <p className="text-xs text-slate-500">Mostrando os 15 primeiros.</p>}
        </div>
      )}

      {!!estado.avisos?.length && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <p className="mb-1 font-semibold">Avisos</p>
          <ul className="list-disc space-y-0.5 pl-4">{estado.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      )}
    </form>
  );
}
