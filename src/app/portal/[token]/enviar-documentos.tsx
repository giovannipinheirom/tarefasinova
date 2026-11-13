"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const LIMITE = 25 * 1024 * 1024;

function nomeSeguro(nome: string) {
  return nome.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\w.-]+/g, "_").slice(-120);
}

export function EnviarDocumentos({ token }: { token: string }) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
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
      const caminho = `portal/${token}/${crypto.randomUUID()}-${nomeSeguro(f.name)}`;
      const up = await supabase.storage.from("anexos").upload(caminho, f, { contentType: f.type || undefined });
      if (up.error) {
        setErro(`Não foi possível enviar ${f.name}. Tente de novo.`);
        continue;
      }
      const reg = await supabase.rpc("portal_registrar_arquivo", {
        p_token: token,
        p_nome: f.name,
        p_caminho: caminho,
        p_tamanho: f.size,
        p_mime: f.type || null,
      });
      if (reg.error) setErro(`Não foi possível registrar ${f.name}.`);
      else ok++;
    }
    setStatus(ok ? `Pronto! ${ok} arquivo(s) enviado(s). Obrigado.` : null);
    setEnviando(false);
    if (entrada.current) entrada.current.value = "";
    router.refresh();
  }

  return (
    <div>
      <label
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 px-4 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50 ${
          enviando ? "pointer-events-none opacity-60" : ""
        }`}
      >
        <span className="text-sm font-semibold text-indigo-700">Toque para escolher os arquivos</span>
        <span className="mt-1 text-xs text-slate-500">PDF, fotos ou planilhas · até 25 MB cada</span>
        <input ref={entrada} type="file" multiple className="sr-only" onChange={(e) => enviar(e.target.files)} />
      </label>
      {status && <p className="mt-2 text-sm text-emerald-700">{status}</p>}
      {erro && <p className="mt-2 text-sm text-red-600">{erro}</p>}
    </div>
  );
}
