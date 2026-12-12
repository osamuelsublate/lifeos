#!/usr/bin/env -S node --disable-warning=ExperimentalWarning
/**
 * O conversor de apps de notas pela linha de comando (onda 6.2; `converter-notas.ts`):
 *
 *   npm run converter-app -w ponte -- <slug> [--cofre <pasta>] [--apps <pasta>] [--backup <pasta>]
 *
 * O cofre, a pasta dos apps e a dos modelos vêm da configuração do LifeOS (`LIFEOS_COFRE`, `LIFEOS_APPS_PASTA`,
 * `LIFEOS_MODELOS`), e as opções trocam. O manifesto antigo vai para `--backup` (padrão:
 * `~/lifeos-backups/apps-de-notas/<slug>-<AAAAMMDD-HHMMSS>/`); as notas ficam como estão. Não sobe o app.
 */
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { lerConfig } from "../nucleo/config.ts";
import { converterAppDeNotas } from "./converter-notas.ts";

const args = process.argv.slice(2);
const opcao = (nome: string) => {
  const i = args.indexOf(`--${nome}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v ? resolve(v.replace(/^~(?=\/|$)/, homedir())) : undefined;
};
const cofre = opcao("cofre");
const apps = opcao("apps");
const backup = opcao("backup");
const slug = args.find((a) => !a.startsWith("--"));
if (!slug) {
  console.error("Uso: npm run converter-app -w ponte -- <slug> [--cofre <pasta>] [--apps <pasta>] [--backup <pasta>]");
  process.exit(2);
}
const c = lerConfig();
const carimbo = new Date().toISOString().replace(/\.\d+Z$/, "").replace(/[-:]/g, "").replace("T", "-");
try {
  const r = await converterAppDeNotas({
    cofre: cofre ?? c.pastaDoCofre,
    slug,
    pastaDosApps: apps ?? c.pastaDosApps,
    pastaDosModelos: c.pastaDosModelos ?? join(import.meta.dirname, "..", "..", "..", "modelos"),
    backup: backup ?? join(homedir(), "lifeos-backups", "apps-de-notas", `${slug}-${carimbo}`),
  });
  console.log(`${r.nome}: ${r.notas} ${r.notas === 1 ? "nota virou linha" : "notas viraram linhas"} em ${r.pasta}`);
  for (const e of r.entidades) console.log(`- ${e.nome} (tabela ${e.tabela}): ${e.linhas} linhas; campos: ${e.campos.map((x) => `${x.coluna} (${x.tipo})`).join(", ") || "título e texto"}`);
  console.log(`As notas de ${r.origem}/ continuam no cofre.${r.manifesto ? ` O manifesto antigo foi para ${r.manifesto}.` : ""}`);
  console.log("Para subir: abra Apps no LifeOS (Ligar) ou peça ao Claude \"sobe o app " + r.slug + "\" (/subir-app).");
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
