"use client";

import { useState } from "react";

export function Copiar({ texto, rotulo = "Copiar link" }: { texto: string; rotulo?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setOk(true);
          setTimeout(() => setOk(false), 2000);
        } catch {
          window.prompt("Copie o link:", texto);
        }
      }}
      className="text-xs font-medium text-slate-600 hover:underline"
    >
      {ok ? "Copiado ✓" : rotulo}
    </button>
  );
}
