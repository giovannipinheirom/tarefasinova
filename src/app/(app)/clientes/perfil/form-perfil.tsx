"use client";

import { useActionState } from "react";
import { enviarPlanilhaPerfil, type EstadoPerfil } from "./actions";

export function FormPerfil() {
  const [estado, acao, enviando] = useActionState<EstadoPerfil, FormData>(enviarPlanilhaPerfil, {});
  const r = estado.resultado;
  return (
    <div className="space-y-4">
      <form action={acao} className="space-y-3">
        <input
          type="file"
          name="arquivo"
          accept=".xlsx"
          required
          className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-indigo-700 hover:file:bg-indigo-100"
        />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="regras" defaultChecked className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
          Reaplicar as regras das obrigações nas empresas alteradas
        </label>
        <button
          disabled={enviando}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {enviando ? "Aplicando…" : "Enviar e aplicar"}
        </button>
      </form>

      {estado.erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">{estado.erro}</p>}
      {r && (
        <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
          <p className="font-medium">Planilha aplicada.</p>
          <ul className="mt-1 list-disc pl-5">
            <li>{r.linhas} empresa(s) lidas, {r.alteradas} com perfil alterado</li>
            <li>{r.parts} mudança(s) de particularidade</li>
            <li>
              {r.responsaveis} troca(s) de responsável ({r.tarefas} tarefa(s) repassadas)
            </li>
            <li>
              Regras: {r.vinculados} obrigação(ões) vinculadas, {r.pausados} pausadas
            </li>
          </ul>
          {r.avisos.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-amber-800">{r.avisos.length} aviso(s)</summary>
              <ul className="mt-1 max-h-48 list-disc overflow-y-auto pl-5 text-xs text-amber-900">
                {r.avisos.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
