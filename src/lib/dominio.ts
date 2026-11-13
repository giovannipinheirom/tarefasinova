// Enumerações do domínio (ver docs/modelo-de-dados.md)

export const FREQUENCIAS: Record<string, string> = {
  D: "Diária",
  L: "Semanal",
  M: "Mensal",
  B: "Bimestral",
  T: "Trimestral",
  "2": "Trimestral 2 cotas",
  "3": "Trimestral 3 cotas",
  "4": "Quadrimestral",
  S: "Semestral",
  A: "Anual",
  E: "Esporádica",
};

export const REGIMES: Record<string, string> = {
  MEI: "MEI",
  SIMPLES: "Simples Nacional",
  PRESUMIDO: "Lucro Presumido",
  REAL: "Lucro Real",
  IMUNE_ISENTA: "Imune / Isenta",
  PF: "Pessoa Física",
  OUTRO: "Outro",
};

export const TIPOS_INSCRICAO: Record<string, string> = {
  CNPJ: "CNPJ",
  CPF: "CPF",
  CEI: "CEI",
  SREG: "Sem registro",
};

export const STATUS_CLIENTE: Record<string, string> = {
  ativo: "Ativo",
  suspenso: "Suspenso",
  inativo: "Inativo",
  prospect: "Prospect",
  encerrado: "Encerrado",
};

export const TIPOS_ATIVIDADE: Record<string, string> = {
  C: "Checklist",
  Z: "Texto livre",
  A: "Arquivo",
  V: "Arquivo conferido",
  N: "Vários arquivos",
  D: "Guia / DARF",
  P: "PDF",
  E: "Enviar e-mail",
  S: "Etapa",
  B: "Valor inteiro",
  F: "Valor (R$)",
  G: "Texto",
};

export type Situacao =
  | "aberta"
  | "acao"
  | "atencao"
  | "atrasada"
  | "concluida"
  | "finalizada"
  | "dispensada";

export const SITUACOES: Record<Situacao, { rotulo: string; classe: string }> = {
  aberta: { rotulo: "Em aberto", classe: "bg-slate-100 text-slate-700 ring-slate-200" },
  acao: { rotulo: "Ação", classe: "bg-sky-50 text-sky-700 ring-sky-200" },
  atencao: { rotulo: "Atenção", classe: "bg-amber-50 text-amber-800 ring-amber-200" },
  atrasada: { rotulo: "Atrasada", classe: "bg-red-50 text-red-700 ring-red-200" },
  concluida: { rotulo: "Em revisão", classe: "bg-violet-50 text-violet-700 ring-violet-200" },
  finalizada: { rotulo: "Finalizada", classe: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  dispensada: { rotulo: "Dispensada", classe: "bg-zinc-100 text-zinc-500 ring-zinc-200" },
};

export const PERMISSOES_DEPTO = [
  ["pode_acessar_todas_tarefas", "Acessa todas as tarefas"],
  ["pode_dispensar_obrigacoes", "Dispensa obrigações"],
  ["pode_abrir_esporadicas", "Abre obrigações esporádicas"],
  ["pode_autorizar_solicitacoes", "Autoriza solicitações"],
  ["pode_definir_responsavel", "Define responsável em solicitações"],
] as const;

/** Mesma regra da view tarefas_situacao (supabase/migrations). */
export function situacaoDe(
  t: { estado: string; data_vencimento: string | null; data_meta: string | null; data_acao: string | null },
  hoje: string,
): Situacao {
  if (t.estado === "dispensada" || t.estado === "finalizada" || t.estado === "concluida") return t.estado;
  if (t.data_vencimento && t.data_vencimento < hoje) return "atrasada";
  if (t.data_meta && t.data_meta < hoje) return "atencao";
  if (t.data_acao && t.data_acao <= hoje) return "acao";
  return "aberta";
}
