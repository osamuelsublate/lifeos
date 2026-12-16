import { z } from "zod";

/**
 * O contrato de um app plugin, `lifeos-app.json` (docs/reestruturacao/spec.md §3.1, §3.2), versão 1. O mesmo
 * validador vale para instalar, importar e o Claude conferir.
 *
 * Nada de caminho absoluto, porta ou comando de máquina no contrato: a porta é do LifeOS (escolhida e nunca mostrada),
 * os comandos ficam no `infra/` (Dockerfile e compose.yaml) e todo caminho é relativo à pasta do app.
 */

export const NOME_DO_CONTRATO = "lifeos-app.json";
export const SLUG_DO_APP = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Chaves que nunca entram no contrato, em qualquer nível, com o porquê. */
const CHAVES_PROIBIDAS: Record<string, string> = {
  porta: "a porta é escolhida pelo LifeOS (o app recebe na variável PORT do compose)",
  portas: "a porta é escolhida pelo LifeOS (o app recebe na variável PORT do compose)",
  port: "a porta é escolhida pelo LifeOS (o app recebe na variável PORT do compose)",
  ports: "a porta é escolhida pelo LifeOS (o app recebe na variável PORT do compose)",
  comando: "comando de máquina não entra no contrato (fica no infra/: Dockerfile e compose.yaml)",
  comandos: "comando de máquina não entra no contrato (fica no infra/: Dockerfile e compose.yaml)",
  command: "comando de máquina não entra no contrato (fica no infra/: Dockerfile e compose.yaml)",
  cmd: "comando de máquina não entra no contrato (fica no infra/: Dockerfile e compose.yaml)",
  script: "comando de máquina não entra no contrato (fica no infra/: Dockerfile e compose.yaml)",
  scripts: "comando de máquina não entra no contrato (fica no infra/: Dockerfile e compose.yaml)",
};

/** Um caminho absoluto (Unix, Windows, `~`) ou com `..`: recusado em qualquer valor de texto do contrato. */
const ehAbsoluto = (s: string) => s.startsWith("/") || s.startsWith("~") || s.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(s);
const sobe = (s: string) => s.split(/[\\/]/).includes("..");

/** Um caminho dentro da pasta do app (`servidor/index.mjs`, `tela`). */
const Caminho = z
  .string()
  .min(1, "não pode ser vazio")
  .max(200, "longo demais")
  .refine((s) => !ehAbsoluto(s), "use um caminho relativo à pasta do app, nunca absoluto")
  .refine((s) => !sobe(s), "o caminho não pode sair da pasta do app (..)");

/** Uma rota relativa ao prefixo do app (`api/webhook`, `widget`): sem a barra do começo. */
const Rota = z
  .string()
  .min(1, "não pode ser vazia")
  .max(200, "longa demais")
  .refine((s) => !s.startsWith("/") && !ehAbsoluto(s), "a rota é relativa ao endereço do app (sem a barra do começo, ex.: api/webhook)")
  .refine((s) => !sobe(s), "a rota não pode sair do endereço do app (..)")
  .refine((s) => !/^[a-z]+:/i.test(s), "a rota é um caminho, não um endereço completo");

/** Uma permissão que o app pode pedir (ver `permissoes`). */
export const PERMISSAO_DO_APP = /^(?:notas:[a-z0-9_-]+(?:\/[a-z0-9_-]+)*|agenda|email|claude|avisos)$/;

/**
 * A rota do cartão do Início (`widget`): `/widget` ou `widget`, sempre relativa ao endereço do app (a barra do começo
 * é tirada; o LifeOS mostra `/apps/<slug>/widget` pelo portão).
 */
const barraDoWidget = (v: unknown) => typeof v === "string" && /^\/[^/\\]/.test(v);
const RotaDoWidget = z.preprocess((v) => (barraDoWidget(v) ? (v as string).slice(1) : v), Rota);

const Nome = z.string().regex(/^[a-z][a-z0-9-]{0,29}$/, "use minúsculas, números e hífens, começando por letra");
/** O nome de uma tabela ou coluna do banco do app (`memoria`). */
const Coluna = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,59}$/, "o nome de uma tabela ou coluna do banco do app (letras, números e _)");

const Ferramentas = z.array(z.enum(["ffmpeg"], { error: "ferramentas: por enquanto, só ffmpeg" })).max(5).optional();
/** Memória (`256m`, `1g`) e CPUs (de 0.1 a 8) de um serviço. */
const Limites = z
  .object({
    memoria: z.string().regex(/^[1-9]\d{0,4}[mg]$/, "limites.memoria: um número com m ou g (ex.: 512m, 1g)").optional(),
    cpus: z.number().min(0.1, "limites.cpus: de 0.1 a 8").max(8, "limites.cpus: de 0.1 a 8").optional(),
  })
  .strict();

/** As variáveis que o LifeOS já dá aos serviços do app: um segredo não pode ter o mesmo nome. */
const VARIAVEIS_DO_LIFEOS = new Set(["PORT", "DATABASE_URL", "REDIS_URL", "NODE_ENV", "PATH", "HOME"]);
/** Um segredo do app (`segredos`): o nome da variável e o que ela é. */
const Segredo = z
  .object({
    nome: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]{0,59}$/, "o nome de uma variável (MAIÚSCULAS e _), nunca o valor")
      .refine((n) => !n.startsWith("LIFEOS_") && !VARIAVEIS_DO_LIFEOS.has(n), "este nome é de uma variável que o LifeOS já dá ao app; use outro"),
    descricao: z.string().max(200, "no máximo 200 letras").default(""),
  })
  .strict();

/** O nome do serviço principal (o que o portão chama) no compose gerado. */
export const SERVICO_PRINCIPAL = "app";

/** As regras entre campos dos serviços (nomes únicos, o worker com entrada, um redis e um postgres no máximo). */
function conferirServicos(c: { servidor: { runtime: string }; dados: { banco: string }; servicos: Array<{ nome: string; tipo: string; runtime?: string; entrada?: string; rota: boolean }> }, ctx: z.RefinementCtx) {
  const vistos = new Set<string>([SERVICO_PRINCIPAL]);
  const contar = (tipo: string) => c.servicos.filter((s) => s.tipo === tipo).length;
  c.servicos.forEach((s, i) => {
    const onde = (campo?: string) => ["servicos", i, ...(campo ? [campo] : [])];
    if (vistos.has(s.nome)) ctx.addIssue({ code: "custom", path: onde("nome"), message: s.nome === SERVICO_PRINCIPAL ? `"${SERVICO_PRINCIPAL}" é o nome do serviço principal` : `o serviço "${s.nome}" aparece duas vezes` });
    vistos.add(s.nome);
    if (s.tipo === "worker") {
      if (!s.entrada) ctx.addIssue({ code: "custom", path: onde("entrada"), message: "o worker precisa da entrada (ex.: servidor/worker.mjs)" });
      if (!s.runtime && c.servidor.runtime === "nenhum") ctx.addIssue({ code: "custom", path: onde("runtime"), message: "o app não tem servidor: diga o runtime do worker (node ou python)" });
    } else {
      if (s.runtime || s.entrada) ctx.addIssue({ code: "custom", path: onde(), message: `um serviço ${s.tipo} usa a imagem padrão do LifeOS: sem runtime nem entrada` });
      // banco e fila só falam dentro da rede do app: nunca recebem pedido do portão
      if (s.rota) ctx.addIssue({ code: "custom", path: onde("rota"), message: `um serviço ${s.tipo} não tem rota: só fala dentro da rede do app (rota é para um serviço do tipo worker que responde HTTP)` });
    }
    if (s.tipo === "postgres" && c.dados.banco !== "postgres") ctx.addIssue({ code: "custom", path: onde("tipo"), message: 'o postgres é o banco do app: declare dados.banco: "postgres"' });
  });
  for (const tipo of ["redis", "postgres"]) if (contar(tipo) > 1) ctx.addIssue({ code: "custom", path: ["servicos"], message: `no máximo um serviço ${tipo}` });
  if (c.dados.banco === "postgres" && !contar("postgres") && vistos.has("postgres")) ctx.addIssue({ code: "custom", path: ["servicos"], message: 'o nome "postgres" fica para o banco do app (dados.banco: "postgres")' });
}

export const Contrato = z
  .object({
    contrato: z.literal(1, { error: "contrato: a versão aceita é 1" }),
    slug: z.string().regex(SLUG_DO_APP, "só minúsculas, números e hífens (ex.: meu-app)").max(40, "no máximo 40 letras"),
    nome: z.string().trim().min(1, "o app precisa de um nome").max(60, "no máximo 60 letras"),
    descricao: z.string().max(300, "no máximo 300 letras").default(""),
    icone: z.string().regex(/^[a-z0-9-]{1,30}$/, "o nome de um ícone do LifeOS (ex.: apps, film)").default("apps"),
    versao: z.string().regex(/^\d+\.\d+\.\d+$/, "no formato 1.0.0").default("0.1.0"),
    tela: z
      .object({
        /** `servidor`: o servidor do app serve a tela; `estatico`: arquivos prontos em `pasta`; `build`: o comando padrão do template gera `pasta`. */
        modo: z.enum(["servidor", "estatico", "build"], { error: "tela.modo: servidor, estatico ou build" }),
        pasta: Caminho.optional(),
      })
      .strict()
      .default({ modo: "servidor" }),
    servidor: z
      .object({
        runtime: z.enum(["node", "python", "nenhum"], { error: "servidor.runtime: node, python ou nenhum" }),
        entrada: Caminho.optional(),
        /** Ferramentas a mais na imagem gerada pelo LifeOS (`infra.ts`). */
        ferramentas: Ferramentas,
        /** A placa de vídeo NVIDIA da máquina para o servidor (quando ela tem; sem placa, sobe sem). */
        gpu: z.boolean().optional(),
      })
      .strict()
      .default({ runtime: "nenhum" }),
    dados: z
      .object({
        /** As ferramentas do Claude sobre o banco (app_esquema, app_consultar, app_alterar; onda 5.1): ainda só SQLite. */
        banco: z.enum(["sqlite", "tinydb", "postgres", "nenhum"], { error: "dados.banco: sqlite, tinydb, postgres ou nenhum" }).default("nenhum"),
        arquivos: z.boolean().default(false),
      })
      .strict()
      .default({ banco: "nenhum", arquivos: false }),
    /**
     * Os serviços extras do guarda-chuva (§4.2, onda 3.1; `infra.ts`), além do principal (`app`): `worker` (o mesmo
     * código do app, outra `entrada`; `runtime` padrão = o do servidor), `redis` e `postgres` (este só com
     * `dados.banco: "postgres"`; sem ele declarado, o LifeOS põe um serviço `postgres`).
     *
     * `rota: true` (só no `worker`, onda 3.2): o serviço responde HTTP em `PORT` e o portão o leva em
     * `/apps/<slug>/<nome>/` (com o prefixo repassado; ele recebe `LIFEOS_BASE=/apps/<slug>/<nome>/`). Um serviço
     * `api` com rota fica com `/apps/<slug>/api/` (sem ele, quem responde ali é o principal). Sem rota, o serviço só
     * fala dentro da rede do app e `/apps/<slug>/<nome>/` dá 404.
     */
    servicos: z
      .array(
        z
          .object({
            nome: Nome,
            tipo: z.enum(["worker", "redis", "postgres"], { error: "servicos.tipo: worker, redis ou postgres" }).default("worker"),
            descricao: z.string().max(200).optional(),
            runtime: z.enum(["node", "python"], { error: "servicos.runtime: node ou python" }).optional(),
            entrada: Caminho.optional(),
            ferramentas: Ferramentas,
            limites: Limites.optional(),
            /** A placa de vídeo NVIDIA da máquina para este worker (Whisper, modelos de IA); sem placa, sobe sem. */
            gpu: z.boolean().optional(),
            rota: z.boolean().default(false),
          })
          .strict(),
      )
      .max(10, "no máximo 10 serviços extras")
      .default([]),
    /** `gerada`: o LifeOS refaz o `infra/` a cada subida; `manual`: nunca mexe; sem o campo, gera só o que falta (`infra.ts`). */
    infra: z.enum(["gerada", "manual"], { error: "infra: gerada ou manual" }).optional(),
    /** O limite do serviço principal (padrão do LifeOS: 512m e 1 CPU). */
    limites: Limites.optional(),
    rotas: z.object({ publicas: z.array(Rota).max(30).default([]) }).strict().default({ publicas: [] }),
    widget: RotaDoWidget.nullable().default(null),
    /**
     * O que entra na busca da Memória (§6.2, onda 5.2; `memoria-app.ts`): por tabela do banco do app, a coluna do
     * título, as colunas de texto e, se faltar a coluna `id`, a que identifica o registro (sem ela, o `rowid`).
     * `link`: a rota da tela do app que abre o registro, com `{id}` (ex.: `itens/{id}`); a Memória leva para
     * `#/apps/<slug>?id=<id>`.
     */
    memoria: z
      .array(
        z
          .object({
            tabela: Coluna,
            id: Coluna.optional(),
            titulo: Coluna,
            texto: z.array(Coluna).max(10, "no máximo 10 colunas de texto").default([]),
            link: Rota.optional(),
          })
          .strict(),
      )
      .max(20)
      .default([]),
    /**
     * O que o app pede ao LifeOS (§6.3, onda 5.3; `permissoes-app.ts`): `notas:<pasta>` (ler as notas de uma pasta do
     * cofre), `agenda` (ler), `email` (ler e preparar rascunho, nunca enviar), `claude` (um pedido curto) e `avisos`
     * (o sino). Pedir não é ter: a pessoa concede cada uma na tela do app (menu › Permissões).
     */
    permissoes: z
      .array(z.string().regex(PERMISSAO_DO_APP, "uma permissão do LifeOS: notas:<pasta> (ex.: notas:financas), agenda, email, claude ou avisos"))
      .max(30)
      .default([]),
    /**
     * As chaves de serviços externos que o app precisa (onda 3.4; `segredo-app.ts`): `[{ nome, descricao }]`, só o
     * nome da variável e o que ela é, nunca o valor. A pessoa preenche na tela do app (menu › Segredos); o app recebe
     * como variável de ambiente nos seus serviços e só liga com todos preenchidos. Um nome solto (`"CHAVE"`) vale como
     * `{ nome: "CHAVE", descricao: "" }`.
     */
    segredos: z
      .array(z.preprocess((v) => (typeof v === "string" ? { nome: v } : v), Segredo))
      .max(30, "no máximo 30 segredos")
      .default([])
      .refine((ss) => new Set(ss.map((s) => s.nome)).size === ss.length, "um segredo aparece duas vezes"),
  })
  .strict()
  .superRefine(conferirServicos);

export type ContratoDoApp = z.infer<typeof Contrato>;

export type ResultadoDoContrato = { ok: true; contrato: ContratoDoApp } | { ok: false; motivos: string[] };

/** Procura chaves proibidas e caminhos absolutos em qualquer nível (antes do esquema, com mensagens melhores). */
function varrer(v: unknown, onde: string, motivos: string[]) {
  if (Array.isArray(v)) {
    v.forEach((x, i) => varrer(x, `${onde}.${i}`, motivos));
    return;
  }
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      const caminho = onde ? `${onde}.${k}` : k;
      const proibida = CHAVES_PROIBIDAS[k.toLowerCase()];
      if (proibida) motivos.push(`${caminho}: ${proibida}`);
      else varrer(x, caminho, motivos);
    }
    return;
  }
  if (typeof v === "string" && ehAbsoluto(v.trim()) && onde !== "descricao" && onde !== "nome" && !(onde === "widget" && barraDoWidget(v)))
    motivos.push(`${onde}: caminho absoluto não entra no contrato (use um caminho relativo à pasta do app)`);
}

/**
 * Valida o conteúdo de um `lifeos-app.json` (o texto ou o objeto já lido). `slugDaPasta`: o nome da pasta do app, que
 * tem de ser igual ao `slug`.
 */
export function validarContrato(entrada: unknown, slugDaPasta?: string): ResultadoDoContrato {
  let bruto = entrada;
  if (typeof entrada === "string") {
    try {
      bruto = JSON.parse(entrada);
    } catch (e) {
      return { ok: false, motivos: [`${NOME_DO_CONTRATO} não é um JSON válido: ${(e as Error).message}`] };
    }
  }
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return { ok: false, motivos: [`${NOME_DO_CONTRATO} tem de ser um objeto JSON ({ … })`] };
  const motivos: string[] = [];
  varrer(bruto, "", motivos);
  if (motivos.length) return { ok: false, motivos };
  const r = Contrato.safeParse(bruto);
  if (!r.success) {
    return {
      ok: false,
      motivos: r.error.issues.map((i) => {
        const onde = i.path.join(".");
        if (i.code === "unrecognized_keys") return `${onde ? `${onde}: ` : ""}campo desconhecido: ${i.keys.join(", ")}`;
        if (i.code === "invalid_type" && i.input === undefined) return `${onde}: falta este campo`;
        return `${onde || "contrato"}: ${i.message}`;
      }),
    };
  }
  if (slugDaPasta !== undefined && r.data.slug !== slugDaPasta) return { ok: false, motivos: [`slug: "${r.data.slug}" não bate com o nome da pasta do app ("${slugDaPasta}")`] };
  return { ok: true, contrato: r.data };
}
