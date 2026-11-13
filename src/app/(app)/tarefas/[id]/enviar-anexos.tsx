"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { registrarAnexo } from "../anexos-actions";

const LIMITE = 25 * 1024 * 1024;

function nomeSeguro(nome: string) {
  return nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(-120);
}

export function EnviarAnexos({
  tarefaId,
  atividades,
}: {
  tarefaId: string;
  atividades: { id: string; titulo: string }[];
}) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [atividadeId, setAtividadeId] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    setErro(null);
    setEnviando(true);
    const supabase = createClient();
    let ok = 0;
    for (const [i, f] of Array.from(arquivos).entries()) {
      setStatus(`Enviando ${i + 1} de ${arquivos.length}: ${f.name}`);
      if (f.size > LIMITE) {
        setErro(`${f.name} passa de 25 MB.`);
        continue;
      }
      const caminho = `tarefas/${tarefaId}/${crypto.randomUUID()}-${nomeSeguro(f.name)}`;
      const up = await supabase.storage.from("anexos").upload(caminho, f, { contentType: f.type || undefined });
      if (up.error) {
        setErro(`${f.name}: ${up.error.message}`);
        continue;
      }
      const r = await registrarAnexo(tarefaId, {
        nome: f.name,
        caminho,
        tamanho: f.size,
        mime: f.type,
        atividadeId: arquivos.length === 1 ? atividadeId || null : null,
      });
      if (r.erro) setErro(`${f.name}: ${r.erro}`);
      else ok++;
    }
    setStatus(ok ? `${ok} arquivo(s) anexado(s).` : null);
    setEnviando(false);
    setAtividadeId("");
    if (entrada.current) entrada.current.value = "";
    router.refresh();
  }

  return (
    <div className="space-y-2">
      {atividades.length > 0 && (
        <select
          value={atividadeId}
          onChange={(e) => setAtividadeId(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          disabled={enviando}
        >
          <option value="">Anexo geral da tarefa</option>
          {atividades.map((a) => (
            <option key={a.id} value={a.id}>
              Para a atividade: {a.titulo}
            </option>
          ))}
        </select>
      )}
      <label
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-500 transition hover:border-indigo-400 hover:bg-indigo-50/40 ${
          enviando ? "pointer-events-none opacity-60" : ""
        }`}
      >
        <span className="font-medium text-indigo-700">Escolher arquivos</span>
        <span className="text-xs">PDF, imagens, planilhas · até 25 MB cada</span>
        <input ref={entrada} type="file" multiple className="sr-only" onChange={(e) => enviar(e.target.files)} />
      </label>
      {status && <p className="text-xs text-slate-500">{status}</p>}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  );
}
