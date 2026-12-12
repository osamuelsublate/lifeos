import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { z, ZodError } from "zod";
import { resolverNoCofre } from "../cofre/caminhos.ts";
import type { Execucoes } from "../execucoes/execucoes.ts";
import { escapar } from "../execucoes/forma.ts";
import type { Notificacoes } from "../execucoes/notificacoes.ts";
import type { Integracoes } from "../integracoes/index.ts";
import { CHAVE_DAS_INTEGRACOES } from "../integracoes/index.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte, erro } from "../nucleo/erros.ts";
import type { ContratoDoApp } from "./contrato.ts";
import { executorReal, type ExecutorDoDocker } from "./docker.ts";
import { lerContratoDoApp, type MemoriaDosApps } from "./memoria-app.ts";
import {
  appDoIp,
  chaveConfere,
  chaveExistente,
  dentroDaPasta,
  exigirPermissao,
  ipv4,
  lerConcessoes,
  pastasDeNotas,
  permissoesDoApp,
  PREFIXO_DA_API,
  semPermissao,
  type Concessoes,
  type RedeDoApp,
} from "./permissoes-app.ts";

/**
 * A API do LifeOS para os apps plugin (docs/reestruturacao/spec.md §6.3, §10; onda 5.3), em `/_lifeos/v1/`.
 *
 * **Só para os containers.** Ela não existe na 7730 (nem no portão): é um servidor à parte que escuta só no endereço
 * do host na rede do Docker (o gateway da rede `bridge`, para onde `host.docker.internal:host-gateway` aponta), na
 * porta `LIFEOS_APPS_API_PORTA` (7732). Nesse endereço, ninguém da rede local chega; e cada pedido passa por três
 * travas, nesta ordem:
 * 1. o IP de origem tem de estar na rede de um app (`<prefixo><slug>-rede`, perguntada ao Docker), e não ser o
 *    gateway (que é o host): é isso que diz **qual** app pede. Fora disso: 403 `fora_da_rede`;
 * 2. a chave desse app (`Authorization: Bearer <LIFEOS_CHAVE_APP>`, ou `X-LifeOS-Chave`): sem ela, errada ou a de
 *    outro app, 401 `chave_invalida`;
 * 3. a permissão da rota, pedida no contrato e concedida na tela: sem ela, 403 `sem_permissao` com o motivo.
 *
 * Rotas (todas JSON):
 * - `GET  /_lifeos/v1/` → `{ app, nome, permissoes: [{ permissao, nome, concedida }] }` (sem permissão)
 * - `GET  notas?pasta=<pasta>` → `{ pastas, notas: [{ caminho, titulo, tamanho, modificada }] }` (só as pastas concedidas)
 * - `GET  notas/ler?caminho=<pasta/nota.md>` → `{ caminho, texto }`
 * - `GET  agenda?de=AAAA-MM-DD&ate=AAAA-MM-DD` → `{ de, ate, eventos }` (padrão: hoje e os 7 dias seguintes)
 * - `GET  email?pasta=&q=&pagina=` → a lista da caixa; `GET email/<id>` → um e-mail
 * - `POST email/rascunhos` `{ para?, assunto?, corpo, em_resposta_a? }` → guarda o rascunho (enviar não existe aqui)
 * - `POST claude` `{ pedido, modelo? }` → `{ execucao, estado, texto, erro }`: um pedido curto, sem ferramentas, de
 *   origem automática (uma escrita pararia em Aprovações), que aparece em Atividade com a origem "app <nome>"; espera
 *   até 90 s, depois devolve `estado: "rodando"` e o app pergunta em `GET claude/<execucao>`
 * - `POST avisos` `{ texto }` → uma notificação no sino ("<nome do app>: texto", leva à tela do app); até 20 por minuto
 * - `POST memoria/avisar` → os dados do app mudaram: a Memória reindexa o app (`memoriaApps.avisar`; sem permissão)
 */

export const ESPERA_DO_CLAUDE_MS = 90_000;
export const MAX_AVISOS_POR_MINUTO = 20;
export const MAX_NOTAS = 2000;
export const MAX_NOTA_BYTES = 1024 * 1024;
const VALIDADE_DAS_REDES_MS = 15_000;
const RECONSULTA_MINIMA_MS = 2_000;

export interface OpcoesDaApiDosApps {
  /** As redes dos apps (os testes simulam o IP de origem); sem isto, pergunta ao Docker. */
  redes?: () => Promise<RedeDoApp[]>;
  executar?: ExecutorDoDocker;
  agora?: () => number;
  esperaDoClaudeMs?: number;
}

interface QuemPede {
  slug: string;
  contrato: ContratoDoApp;
  concessoes: Concessoes;
}

/** As redes dos apps no Docker: `<prefixo><slug>-rede`, com as sub-redes e os gateways. */
export async function redesDoDocker(executar: ExecutorDoDocker, prefixo: string): Promise<RedeDoApp[]> {
  const ls = await executar(["network", "ls", "--filter", `name=${prefixo}`, "--format", "{{.Name}}"]);
  if (ls.codigo !== 0) throw new Error(ls.erro.trim() || "o Docker não listou as redes");
  const padrao = new RegExp(`^${prefixo.replace(/[-]/g, "\\-")}([a-z0-9]+(?:-[a-z0-9]+)*)-rede$`);
  const nomes = ls.saida.split("\n").map((l) => l.trim()).filter((n) => padrao.test(n));
  if (!nomes.length) return [];
  const ins = await executar(["network", "inspect", ...nomes, "--format", "{{json .}}"]);
  if (ins.codigo !== 0) throw new Error(ins.erro.trim() || "o Docker não mostrou as redes");
  const redes: RedeDoApp[] = [];
  for (const l of ins.saida.split("\n")) {
    if (!l.trim()) continue;
    try {
      const r = JSON.parse(l) as { Name?: string; IPAM?: { Config?: Array<{ Subnet?: string; Gateway?: string }> | null } };
      const slug = padrao.exec(r.Name ?? "")?.[1];
      if (!slug) continue;
      const cfg = r.IPAM?.Config ?? [];
      redes.push({
        slug,
        subredes: cfg.map((c) => c.Subnet ?? "").filter((s) => /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(s)),
        gateways: cfg.map((c) => c.Gateway ?? "").filter((g) => !!ipv4(g)),
      });
    } catch {
      /* uma linha que não é JSON não derruba as outras */
    }
  }
  return redes;
}

/** O endereço do host na rede `bridge` do Docker (para onde `host-gateway` aponta), ou `null`. */
export async function gatewayDoDocker(executar: ExecutorDoDocker): Promise<string | null> {
  const r = await executar(["network", "inspect", "bridge", "--format", "{{range .IPAM.Config}}{{.Gateway}} {{end}}"]);
  if (r.codigo !== 0) return null;
  return r.saida.split(/\s+/).map((x) => ipv4(x)).find((x): x is string => !!x && x !== "0.0.0.0") ?? null;
}

const Data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "no formato AAAA-MM-DD");
const DaAgenda = z.object({ de: Data.optional(), ate: Data.optional() });
const DasNotas = z.object({ pasta: z.string().max(300).optional() });
const DaNota = z.object({ caminho: z.string().min(1).max(500) });
const DoEmail = z.object({
  pasta: z.enum(["entrada", "rascunhos", "enviados", "feitos", "adiados"]).optional(),
  grupo: z.string().max(40).optional(),
  q: z.string().max(200).optional(),
  pagina: z.coerce.number().int().min(1).max(1000).optional(),
  porPagina: z.coerce.number().int().min(1).max(100).optional(),
});
const DoClaude = z.object({
  pedido: z
    .string()
    .trim()
    .min(1, "escreva o pedido")
    .max(4000, "um pedido curto: no máximo 4000 letras")
    .refine((s) => !s.startsWith("/"), "o app não roda skills: mande o pedido em texto"),
  modelo: z.enum(["haiku", "sonnet"]).default("haiku"),
});
const DoAviso = z.object({ texto: z.string().trim().min(1, "escreva o aviso").max(300, "no máximo 300 letras") });

const hojeEm = (fuso: string, agora: number) => new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(agora));
const somarDias = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function servico<T>(ctx: Contexto, nome: string): T {
  const s = ctx.servicos.get(nome) as T | undefined;
  if (!s) throw new ErroDaPonte(503, "indisponivel", `Esta parte do LifeOS (${nome}) não está ligada agora.`);
  return s;
}

/** As notas `.md` de uma pasta do cofre, sem seguir links simbólicos nem entrar em pastas ocultas. */
function listarNotas(raizDoCofre: string, pasta: string, lista: Array<{ caminho: string; titulo: string; tamanho: number; modificada: string }>) {
  const { abs, rel } = resolverNoCofre(raizDoCofre, pasta);
  if (!existsSync(abs)) return;
  const andar = (dir: string, relDir: string, fundo: number) => {
    if (fundo > 12 || lista.length >= MAX_NOTAS) return;
    let itens: import("node:fs").Dirent[];
    try {
      itens = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of itens.sort((a, b) => a.name.localeCompare(b.name))) {
      if (lista.length >= MAX_NOTAS) return;
      if (d.name.startsWith(".") || d.name.includes(".lifeos-tmp-")) continue;
      const r = `${relDir}/${d.name}`;
      if (d.isDirectory()) andar(join(dir, d.name), r, fundo + 1);
      else if (d.isFile() && d.name.endsWith(".md")) {
        const st = statSync(join(dir, d.name));
        lista.push({ caminho: r, titulo: d.name.replace(/\.md$/, ""), tamanho: st.size, modificada: st.mtime.toISOString() });
      }
    }
  };
  andar(abs, rel, 0);
}

/** Uma nota de uma pasta concedida: o caminho real (sem link simbólico para fora) tem de cair dentro da pasta. */
function lerNota(raizDoCofre: string, caminho: string, pastas: string[], nomeDoApp: string): { caminho: string; texto: string } {
  const { abs, rel } = resolverNoCofre(raizDoCofre, caminho);
  const pasta = pastas.find((p) => dentroDaPasta(rel, p));
  if (!pasta) throw semPermissao(nomeDoApp, `notas:${rel.split("/").slice(0, -1).join("/") || rel}`, false);
  if (rel.split("/").some((p) => p.startsWith(".")) || !rel.endsWith(".md")) throw new ErroDaPonte(400, "invalido", "Só notas .md, fora de pastas ocultas.");
  if (!existsSync(abs)) throw new ErroDaPonte(404, "nao_encontrado", `A nota ${rel} não existe.`);
  const real = realpathSync(abs);
  const raizDaPasta = realpathSync(join(raizDoCofre, ...pasta.split("/")));
  if (!real.startsWith(raizDaPasta + sep)) throw new ErroDaPonte(403, "caminho_proibido", "Essa nota aponta para fora da pasta concedida.");
  const st = statSync(real);
  if (!st.isFile()) throw new ErroDaPonte(400, "invalido", `${rel} não é uma nota.`);
  if (st.size > MAX_NOTA_BYTES) throw new ErroDaPonte(413, "grande_demais", `A nota ${rel} passa de 1 MB.`);
  return { caminho: rel, texto: readFileSync(real, "utf8") };
}

/**
 * Monta o servidor da API dos apps (um Fastify à parte, sem o token nem o Host da 7730). Quem escuta é
 * `ligarApiDosApps`; os testes usam `inject` com `remoteAddress`.
 */
export function criarApiDosApps(ctx: Contexto, o: OpcoesDaApiDosApps = {}): FastifyInstance {
  const agora = o.agora ?? Date.now;
  const prefixo = ctx.config.prefixoDosProjetos ?? "lifeos-";
  const executar = o.executar ?? executorReal();
  const lerRedes = o.redes ?? (() => redesDoDocker(executar, prefixo));
  const esperaDoClaude = o.esperaDoClaudeMs ?? ESPERA_DO_CLAUDE_MS;
  let redes: { lista: RedeDoApp[]; em: number } | null = null;
  let consultando: Promise<RedeDoApp[]> | null = null;
  const avisosRecentes = new Map<string, number[]>();
  /** As execuções abertas por cada app (para o `GET claude/:id` só mostrar as do próprio app). */
  const execucoesDoApp = new Map<string, string>();
  const quem = new WeakMap<FastifyRequest, QuemPede>();

  async function redesAgora(forcar: boolean): Promise<RedeDoApp[]> {
    const velho = !redes || agora() - redes.em > VALIDADE_DAS_REDES_MS;
    const pode = !redes || agora() - redes.em > RECONSULTA_MINIMA_MS;
    if (!velho && !(forcar && pode)) return redes!.lista;
    consultando ??= lerRedes()
      .then((lista) => {
        redes = { lista, em: agora() };
        return lista;
      })
      .catch(() => {
        // sem o Docker, ninguém é de rede nenhuma (fechado por padrão)
        redes = { lista: [], em: agora() };
        return [];
      })
      .finally(() => {
        consultando = null;
      });
    return consultando;
  }

  async function slugDoIp(ip: string | null): Promise<string | null> {
    if (!ip) return null;
    return appDoIp(ip, await redesAgora(false)) ?? appDoIp(ip, await redesAgora(true));
  }

  const api = Fastify({ logger: false, bodyLimit: 256 * 1024, trustProxy: false });

  api.setErrorHandler((e, _req, res) => {
    if (e instanceof ErroDaPonte) return res.code(e.status).send(erro(e.codigo, e.message));
    if (e instanceof ZodError) {
      const i = e.issues[0];
      return res.code(400).send(erro("invalido", `Dado inválido em ${i?.path.join(".") || "corpo"}: ${i?.message ?? "formato errado"}.`));
    }
    const status = (e as { statusCode?: number }).statusCode;
    if (status && status < 500) return res.code(status).send(erro("pedido_invalido", "Pedido inválido."));
    return res.code(500).send(erro("erro_interno", "Algo deu errado no LifeOS."));
  });
  api.setNotFoundHandler((_req, res) => res.code(404).send(erro("rota_inexistente", `Esta rota não existe na API do LifeOS para os apps (${PREFIXO_DA_API}).`)));

  api.addHook("onRequest", async (req, res) => {
    res.header("Cache-Control", "no-store");
    const slug = await slugDoIp(ipv4(req.ip));
    if (!slug) return res.code(403).send(erro("fora_da_rede", "A API do LifeOS para os apps só responde aos containers dos apps."));
    const auth = req.headers.authorization;
    const doCab = req.headers["x-lifeos-chave"];
    const recebida = typeof auth === "string" && /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, "").trim() : typeof doCab === "string" ? doCab.trim() : "";
    if (!chaveConfere(recebida, chaveExistente(ctx.config.pastaDeDados, slug)))
      return res.code(401).send(erro("chave_invalida", "Chave do app inválida: use a LIFEOS_CHAVE_APP que o LifeOS deu a este app (Authorization: Bearer …)."));
    const contrato = lerContratoDoApp(ctx.config.pastaDosApps, slug);
    if (!contrato) return res.code(403).send(erro("app_desconhecido", `O app ${slug} não está instalado (ou o lifeos-app.json não vale).`));
    quem.set(req, { slug, contrato, concessoes: lerConcessoes(ctx.config.pastaDeDados, slug) });
  });

  const de = (req: FastifyRequest): QuemPede => {
    const q = quem.get(req);
    if (!q) throw new ErroDaPonte(401, "chave_invalida", "Chave do app inválida.");
    return q;
  };
  const exigir = (req: FastifyRequest, permissao: string) => {
    const q = de(req);
    exigirPermissao(q.contrato, q.concessoes, permissao);
    return q;
  };
  const v = PREFIXO_DA_API; // `/_lifeos/v1/`

  api.get(v, async (req) => {
    const q = de(req);
    return { app: q.slug, nome: q.contrato.nome, permissoes: permissoesDoApp(q.contrato, q.concessoes).map((p) => ({ permissao: p.permissao, nome: p.nome, concedida: p.concedida })) };
  });

  // ---------------------------------------------------------------- notas
  api.get(`${v}notas`, async (req) => {
    const q = de(req);
    const { pasta } = DasNotas.parse(req.query ?? {});
    const pastas = pastasDeNotas(q.contrato, q.concessoes);
    if (!pastas.length) throw semPermissao(q.contrato.nome, q.contrato.permissoes.find((p) => p.startsWith("notas:")) ?? "notas:<pasta>", q.contrato.permissoes.some((p) => p.startsWith("notas:")));
    let alvo = pastas;
    if (pasta !== undefined) {
      const limpa = pasta.replace(/^\/+|\/+$/g, "");
      if (!pastas.some((p) => dentroDaPasta(limpa, p))) throw semPermissao(q.contrato.nome, `notas:${limpa}`, q.contrato.permissoes.includes(`notas:${limpa}`));
      alvo = [limpa];
    }
    const notas: Array<{ caminho: string; titulo: string; tamanho: number; modificada: string }> = [];
    for (const p of alvo) listarNotas(ctx.config.pastaDoCofre, p, notas);
    return { pastas, notas };
  });

  api.get(`${v}notas/ler`, async (req) => {
    const q = de(req);
    const { caminho } = DaNota.parse(req.query ?? {});
    const pastas = pastasDeNotas(q.contrato, q.concessoes);
    return lerNota(ctx.config.pastaDoCofre, caminho, pastas, q.contrato.nome);
  });

  // ---------------------------------------------------------------- agenda
  api.get(`${v}agenda`, async (req) => {
    exigir(req, "agenda");
    const f = DaAgenda.parse(req.query ?? {});
    const d = f.de ?? hojeEm(ctx.config.fuso, agora());
    const a = f.ate ?? somarDias(d, 7);
    if (a < d) throw new ErroDaPonte(400, "invalido", "ate vem antes de de.");
    if (Date.parse(a) - Date.parse(d) > 366 * 86_400_000) throw new ErroDaPonte(400, "invalido", "No máximo um ano por vez.");
    const agenda = servico<{ listar(op: { de?: string; ate?: string; expandir?: boolean }): Promise<unknown[]> }>(ctx, "agenda");
    return { de: d, ate: a, eventos: await agenda.listar({ de: d, ate: a, expandir: true }) };
  });

  // ---------------------------------------------------------------- e-mail (ler e rascunho; enviar não existe)
  api.get(`${v}email`, async (req) => {
    exigir(req, "email");
    const f = DoEmail.parse(req.query ?? {});
    return servico<Integracoes>(ctx, CHAVE_DAS_INTEGRACOES).email.listar(f);
  });
  api.get<{ Params: { id: string } }>(`${v}email/:id`, async (req) => {
    exigir(req, "email");
    return servico<Integracoes>(ctx, CHAVE_DAS_INTEGRACOES).email.obter(String(req.params.id).slice(0, 300));
  });
  api.post(`${v}email/rascunhos`, async (req, res) => {
    exigir(req, "email");
    const corpo = { ...((req.body ?? {}) as Record<string, unknown>) };
    delete corpo.rascunho_id; // o app não mexe nos rascunhos de fora, só cria os dele
    return res.code(201).send(servico<Integracoes>(ctx, CHAVE_DAS_INTEGRACOES).email.rascunho(corpo));
  });

  // ---------------------------------------------------------------- claude
  const respostaDaExecucao = (ex: { id: string; estado: string; texto?: string; erro?: string | null }) => ({
    execucao: ex.id,
    estado: ex.estado === "fila" || ex.estado === "rodando" ? "rodando" : ex.estado,
    texto: ex.texto ?? "",
    erro: ex.erro ?? null,
  });
  api.post(`${v}claude`, async (req) => {
    const q = exigir(req, "claude");
    const p = DoClaude.parse(req.body ?? {});
    const execucoes = servico<Execucoes>(ctx, "execucoes");
    // origem automática ("rotina"): o que escreveria fora para em Aprovações; e sem ferramentas nenhuma
    const ex = execucoes.abrir({ pedido: p.pedido, modelo: p.modelo, origem: "rotina", contexto: [], anexos: [], tela: `app ${q.contrato.nome}` }, { ferramentas: [], gatilho: `app ${q.contrato.nome}` });
    execucoesDoApp.set(ex.id, q.slug);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fim = await Promise.race([
      execucoes.esperar(ex.id),
      new Promise<null>((ok) => {
        timer = setTimeout(() => ok(null), esperaDoClaude);
      }),
    ]).finally(() => clearTimeout(timer));
    return respostaDaExecucao(fim ?? execucoes.obter(ex.id) ?? ex);
  });
  api.get<{ Params: { id: string } }>(`${v}claude/:id`, async (req) => {
    const q = exigir(req, "claude");
    const id = String(req.params.id);
    const ex = execucoesDoApp.get(id) === q.slug ? servico<Execucoes>(ctx, "execucoes").obter(id) : undefined;
    if (!ex) throw new ErroDaPonte(404, "nao_encontrado", "Este pedido não existe (ou não é deste app).");
    return respostaDaExecucao(ex);
  });

  // ---------------------------------------------------------------- avisos
  api.post(`${v}avisos`, async (req, res) => {
    const q = exigir(req, "avisos");
    const { texto } = DoAviso.parse(req.body ?? {});
    const recentes = (avisosRecentes.get(q.slug) ?? []).filter((t) => agora() - t < 60_000);
    if (recentes.length >= MAX_AVISOS_POR_MINUTO) throw new ErroDaPonte(429, "avisos_demais", `No máximo ${MAX_AVISOS_POR_MINUTO} avisos por minuto.`);
    avisosRecentes.set(q.slug, [...recentes, agora()]);
    const n = servico<Notificacoes>(ctx, "notificacoes").criar({ txt: `<b>${escapar(q.contrato.nome)}</b><br>${escapar(texto)}`, rota: `apps/${q.slug}`, tipo: `app:${q.slug}` });
    return res.code(201).send({ aviso: n.id });
  });

  // ---------------------------------------------------------------- memória
  api.post(`${v}memoria/avisar`, async (req, res) => {
    const q = de(req);
    servico<Pick<MemoriaDosApps, "avisar">>(ctx, "memoriaApps").avisar(q.slug);
    return res.code(202).send({ ok: true });
  });

  return api;
}

export interface EstadoDaApiDosApps {
  escutando: boolean;
  /** `host:porta` em que escuta, quando escuta. */
  endereco: string | null;
  erro: string | null;
}

/**
 * Liga a API dos apps no endereço do host na rede do Docker (`LIFEOS_APPS_API_HOST`, ou o gateway da rede `bridge`).
 * Sem o Docker (ou sem o endereço), tenta de novo a cada 30 s. Nunca escuta em `0.0.0.0` nem em `127.0.0.1` (o
 * container não chega lá, e a 7730 já é do LifeOS).
 */
export function ligarApiDosApps(ctx: Contexto, o: OpcoesDaApiDosApps & { log?: (msg: string) => void; intervaloMs?: number } = {}) {
  const executar = o.executar ?? executorReal();
  const porta = ctx.config.portaDaApiDosApps ?? 7732;
  const estado: EstadoDaApiDosApps = { escutando: false, endereco: null, erro: null };
  let api: FastifyInstance | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let fechado = false;

  async function tentar() {
    timer = null;
    if (fechado || estado.escutando) return;
    const host = ctx.config.hostDaApiDosApps ?? (await gatewayDoDocker(executar).catch(() => null));
    const ip = ipv4(host ?? undefined);
    if (!ip || ip === "0.0.0.0" || ip.startsWith("127.")) {
      estado.erro = host
        ? `Endereço recusado para a API dos apps: ${host}. Ela só escuta no endereço do host na rede do Docker (nunca em 0.0.0.0 nem em 127.0.0.1): tire LIFEOS_APPS_API_HOST para o LifeOS achar sozinho.`
        : "O Docker não respondeu com o endereço do host na rede dele: a API dos apps liga quando o Docker estiver de pé (o LifeOS tenta de novo a cada 30 s).";
      if (!fechado) timer = setTimeout(() => void tentar(), o.intervaloMs ?? 30_000);
      timer?.unref?.();
      return;
    }
    const nova = criarApiDosApps(ctx, o);
    try {
      await nova.listen({ host: ip, port: porta });
      if (fechado) {
        await nova.close();
        return;
      }
      api = nova;
      estado.escutando = true;
      estado.endereco = `${ip}:${porta}`;
      estado.erro = null;
      o.log?.(`API dos apps escutando em ${ip}:${porta} (só para os containers)`);
    } catch (e) {
      await nova.close().catch(() => {});
      estado.erro = `A API dos apps não ligou em ${ip}:${porta}: ${(e as Error).message}`;
      o.log?.(estado.erro);
      if (!fechado) timer = setTimeout(() => void tentar(), o.intervaloMs ?? 30_000);
      timer?.unref?.();
    }
  }

  return {
    estado: () => ({ ...estado }),
    ligar: () => tentar(),
    async fechar() {
      fechado = true;
      if (timer) clearTimeout(timer);
      timer = null;
      const a = api;
      api = null;
      estado.escutando = false;
      if (a) await a.close();
    },
  };
}
