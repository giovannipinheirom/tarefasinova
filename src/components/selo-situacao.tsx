import { Selo } from "@/components/ui";
import { SITUACOES, type Situacao } from "@/lib/dominio";

export function SeloSituacao({ s }: { s: string }) {
  const info = SITUACOES[s as Situacao] ?? SITUACOES.aberta;
  return <Selo classe={info.classe}>{info.rotulo}</Selo>;
}
