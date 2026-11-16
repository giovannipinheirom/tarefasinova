"use client";

import { useSyncExternalStore } from "react";

type Tema = "claro" | "escuro" | "sistema";
const ORDEM: Tema[] = ["sistema", "claro", "escuro"];
const ROTULO: Record<Tema, string> = { sistema: "🖥️ Tema: automático", claro: "☀️ Tema: claro", escuro: "🌙 Tema: escuro" };

function lerTema(): Tema {
  try {
    const t = localStorage.getItem("tema");
    return t === "claro" || t === "escuro" ? t : "sistema";
  } catch {
    return "sistema";
  }
}

function aplicar(t: Tema) {
  const escuro = t === "escuro" || (t === "sistema" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", escuro);
}

const ouvintes = new Set<() => void>();
function assinar(f: () => void) {
  ouvintes.add(f);
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const mudou = () => aplicar(lerTema());
  mq.addEventListener("change", mudou);
  return () => {
    ouvintes.delete(f);
    mq.removeEventListener("change", mudou);
  };
}

/** Botão que alterna entre tema automático, claro e escuro (fica salvo neste navegador). */
export function AlternarTema() {
  const tema = useSyncExternalStore(assinar, lerTema, () => "sistema" as Tema);
  return (
    <button
      type="button"
      onClick={() => {
        const prox = ORDEM[(ORDEM.indexOf(tema) + 1) % ORDEM.length];
        try {
          localStorage.setItem("tema", prox);
        } catch {}
        aplicar(prox);
        ouvintes.forEach((f) => f());
      }}
      className="text-xs text-slate-500 hover:text-slate-800"
      title="Alternar tema"
    >
      {ROTULO[tema]}
    </button>
  );
}
