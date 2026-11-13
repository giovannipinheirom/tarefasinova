"use server";

import { cookies } from "next/headers";
import { COOKIE_DEPTO, departamentosDoUsuario } from "@/lib/departamento";

export async function escolherDepartamento(id: string | null) {
  const jar = await cookies();
  const permitidos = await departamentosDoUsuario();
  if (id && permitidos.some((d) => d.id === id)) {
    jar.set(COOKIE_DEPTO, id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  } else {
    jar.delete(COOKIE_DEPTO);
  }
}
