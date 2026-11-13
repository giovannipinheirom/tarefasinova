"use client";

/** Caixa que marca/desmarca todas as caixas `name` do mesmo formulário. */
export function MarcarTodos({ name, form }: { name: string; form: string }) {
  return (
    <input
      type="checkbox"
      aria-label="Marcar todos"
      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
      onChange={(e) => {
        document
          .querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"][form="${form}"]`)
          .forEach((c) => (c.checked = e.target.checked));
      }}
    />
  );
}
