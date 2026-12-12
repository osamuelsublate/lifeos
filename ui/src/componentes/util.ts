/** Junta classes, pulando as vazias: `cls("btn", pri && "pri")` → `"btn pri"`. */
export const cls = (...partes: (string | false | null | undefined)[]) => partes.filter(Boolean).join(" ");
