"""Gera src/app/tema-escuro.css a partir da paleta do Tailwind.

O modo escuro troca as variáveis de cor (--color-*) quando <html> tem a classe "dark":
cinzas (slate/zinc) são invertidos e os tons claros das cores viram tons escuros.
Assim todas as telas mudam juntas, sem precisar de classes dark: em cada componente.

Rodar de novo só se atualizar o Tailwind:  python scripts/gerar-tema-escuro.py
"""
import re
from pathlib import Path

raiz = Path(__file__).resolve().parent.parent
tema = (raiz / "node_modules/tailwindcss/theme.css").read_text(encoding="utf8")
cor = {(m[1], m[2]): m[3] for m in re.finditer(r"--color-([a-z]+)-(\d+):\s*([^;]+);", tema)}

SUPERFICIE = "#111a2b"  # fundo dos cartões (bg-white)
CINZAS = ["slate", "zinc"]
CORES = ["red", "orange", "amber", "lime", "emerald", "teal", "sky", "indigo", "violet", "fuchsia", "rose"]
TONS = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"]

linhas = [
    "/* Gerado por scripts/gerar-tema-escuro.py — não edite à mão. */",
    ".dark {",
    "  color-scheme: dark;",
]
for c in CINZAS:
    o = lambda t: cor[(c, t)]
    inv = {
        "50": f"color-mix(in oklab, {o('900')} 55%, {o('950')})",
        "100": f"color-mix(in oklab, {o('800')} 70%, {o('900')})",
        "200": f"color-mix(in oklab, {o('700')} 75%, {o('800')})",
        "300": o("600"),
        "400": o("500"),
        "500": o("400"),
        "600": o("300"),
        "700": o("200"),
        "800": o("100"),
        "900": o("50"),
        "950": "#ffffff",
    }
    linhas += [f"  --color-{c}-{t}: {v};" for t, v in inv.items()]
for c in CORES:
    o = lambda t: cor[(c, t)]
    escuro = {
        "50": f"color-mix(in oklab, {o('500')} 14%, {SUPERFICIE})",
        "100": f"color-mix(in oklab, {o('500')} 24%, {SUPERFICIE})",
        "200": f"color-mix(in oklab, {o('500')} 38%, {SUPERFICIE})",
        "300": f"color-mix(in oklab, {o('500')} 58%, {SUPERFICIE})",
        "700": o("300"),
        "800": o("200"),
        "900": o("100"),
        "950": o("50"),
    }
    linhas += [f"  --color-{c}-{t}: {v};" for t, v in escuro.items()]
linhas.append("}")

# fundos brancos viram a superfície escura (o texto branco continua branco)
linhas += [
    f".dark .bg-white, .dark .hover\\:bg-white:hover {{ background-color: {SUPERFICIE}; }}",
    ".dark body { background-color: var(--color-slate-50); }",
]
# Botões e textos que dependem do tom original (ex.: hover:bg-indigo-700 com texto branco,
# contadores text-indigo-100 dentro de um chip indigo-600)
for c in CORES + CINZAS:
    for t in ["700", "800", "900"]:
        v = cor[(c, t)] if c in CORES else cor[(c, t)]
        linhas.append(f".dark .bg-{c}-{t}, .dark .hover\\:bg-{c}-{t}:hover {{ background-color: {v}; }}")
for c in CORES:
    for t in ["50", "100", "200"]:
        linhas.append(f".dark .text-{c}-{t} {{ color: {cor[(c, t)]}; }}")
# cores da marca usadas em texto
linhas += [
    ".dark .text-\\[\\#8e2381\\] { color: #d27ac8; }",
    ".dark .text-\\[\\#5a6bb2\\] { color: #9aa8e6; }",
    "/* logo colorido sobre fundo escuro */",
    ".dark .logo-claro { background: #ffffff; border-radius: 0.75rem; padding: 0.5rem 0.75rem; }",
    "/* campos sem cor de fundo definida */",
    f".dark input:not([type=checkbox]):not([type=radio]):not([type=file]), .dark select, .dark textarea {{ background-color: {SUPERFICIE}; color: inherit; }}",
]
destino = raiz / "src/app/tema-escuro.css"
destino.write_text("\n".join(linhas) + "\n", encoding="utf8")
print(f"ok: {destino} ({len(linhas)} linhas)")
