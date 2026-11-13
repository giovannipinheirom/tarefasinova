"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Paleta validada (scripts do skill dataviz): azul × vermelho seguros para daltonismo;
// cinza neutro para o que ainda está pendente.
const SERIES = [
  { chave: "no_prazo", rotulo: "No prazo", cor: "#2a78d6" },
  { chave: "com_atraso", rotulo: "Com atraso", cor: "#d03b3b" },
  { chave: "pendentes", rotulo: "Pendentes", cor: "#8a8984" },
] as const;

export type PontoMensal = { mes: string; no_prazo: number; com_atraso: number; pendentes: number };

export function GraficoPerformance({ dados }: { dados: PontoMensal[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="#e7e6e2" />
          <XAxis dataKey="mes" tickLine={false} axisLine={{ stroke: "#d4d3cd" }} tick={{ fill: "#52514e", fontSize: 12 }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#52514e", fontSize: 12 }} />
          <Tooltip
            cursor={{ fill: "rgba(15, 23, 42, 0.04)" }}
            contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12, color: "#0b0b0b" }}
            labelStyle={{ fontWeight: 600, marginBottom: 4 }}
            formatter={(v, nome) => [String(v), nome]}
          />
          <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: "#52514e", paddingTop: 8 }} />
          {SERIES.map((s, i) => (
            <Bar
              key={s.chave}
              dataKey={s.chave}
              name={s.rotulo}
              stackId="t"
              fill={s.cor}
              stroke="#ffffff"
              strokeWidth={2}
              radius={i === SERIES.length - 1 ? [4, 4, 0, 0] : 0}
              maxBarSize={44}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
