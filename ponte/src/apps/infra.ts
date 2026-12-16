import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { stringify } from "yaml";
import { SERVICO_PRINCIPAL, type ContratoDoApp } from "./contrato.ts";

/**
 * A infraestrutura gerada de um app plugin (docs/reestruturacao/spec.md §4.2, onda 3.1): o `infra/compose.yaml` (e os
 * Dockerfiles que ele usa) a partir do contrato.
 *
 * - **Simples**: um serviço, o principal (`app`), que o portão chama: o servidor do app (Node ou Python) ou, num app
 *   sem servidor, o servidor estático padrão do LifeOS (`infra/estatico.mjs`) com a tela pronta.
 * - **Guarda-chuva**: o principal mais os `servicos` do contrato: `worker` (o mesmo código, outra entrada), `redis` e
 *   `postgres` (o banco do app quando `dados.banco: "postgres"`; o LifeOS põe o serviço `postgres` se faltar).
 *
 * Tudo na rede só do app, com o usuário dono das pastas do app, `restart: unless-stopped`, `no-new-privileges` e
 * limite de memória e CPU. Publicam porta (em `127.0.0.1`, a que o LifeOS escolheu na faixa interna) só o principal e
 * os serviços com `rota` (onda 3.2: `LIFEOS_PORTA_<NOME>`, que o portão leva a `/apps/<slug>/<nome>/`); banco, fila e
 * worker sem rota não publicam nada e só falam dentro da rede do app. As imagens base são
 * as padrão do LifeOS: `node:22-slim` e `python:3.12-slim` com `uv`, e o ffmpeg quando o contrato pede.
 *
 * Quando gera: `infra: "gerada"` no contrato, a cada subida; `infra: "manual"`, nunca; sem o campo, só quando o
 * `infra/compose.yaml` não existe ou ainda tem a marca "Gerado pelo LifeOS" na primeira linha (tirar a marca, ou
 * escrever o arquivo à mão, faz o LifeOS respeitar o que está lá). Um Dockerfile escrito à mão (sem a marca) também
 * fica, exceto com `infra: "gerada"`.
 */

export const PASTA_DA_INFRA = "infra";
export const ARQUIVO_COMPOSE = join(PASTA_DA_INFRA, "compose.yaml");
/**
 * O complemento com a placa de vídeo (os serviços com `gpu: true`): o LifeOS só junta ao `compose.yaml` quando o Docker
 * da máquina tem o runtime da NVIDIA; sem placa, o app sobe igual, na CPU.
 */
export const ARQUIVO_COMPOSE_GPU = join(PASTA_DA_INFRA, "compose.gpu.yaml");
/** Onde fica, dentro do container, o cache que sobrevive a recriar (modelos baixados, como os do Whisper). */
export const CACHE_NO_CONTAINER = "/cache";
/** A primeira linha de todo arquivo gerado. */
export const MARCA = "Gerado pelo LifeOS";
/** A porta do servidor do app dentro do container (o app lê em `PORT`). */
export const PORTA_NO_CONTAINER = 8080;
export const IMAGENS = { node: "node:22-slim", python: "python:3.12-slim", redis: "redis:7-alpine", postgres: "postgres:16-alpine" } as const;
export const LIMITES_PADRAO = {
  app: { memoria: "512m", cpus: 1 },
  worker: { memoria: "512m", cpus: 1 },
  redis: { memoria: "128m", cpus: 0.25 },
  postgres: { memoria: "256m", cpus: 0.5 },
} as const;
/** O usuário, a senha e o banco do Postgres do app (a senha vem do LifeOS em `LIFEOS_PG_SENHA`). */
export const POSTGRES = { usuario: "app", banco: "app" } as const;

export type TipoDoServico = "app" | "worker" | "redis" | "postgres";
export type RuntimeDaImagem = "node" | "python";

/** Um serviço do compose gerado. */
export interface ServicoDaInfra {
  nome: string;
  tipo: TipoDoServico;
  descricao: string;
  /** A imagem de código (app e worker). */
  runtime?: RuntimeDaImagem;
  entrada?: string;
  /** O principal de um app sem servidor: o servidor estático do LifeOS servindo esta pasta. */
  estatico?: string;
  ferramentas: string[];
  limites: { memoria: string; cpus: number };
  /** Pede a placa de vídeo NVIDIA (`compose.gpu.yaml`). */
  gpu: boolean;
  /** Um serviço extra que responde HTTP e o portão leva a `/apps/<slug>/<nome>/` (publica `LIFEOS_PORTA_<NOME>`). */
  rota: boolean;
}

/** A variável com a porta publicada de um serviço com rota (`painel-web` → `LIFEOS_PORTA_PAINEL_WEB`). */
export const variavelDaPorta = (nome: string) => `LIFEOS_PORTA_${nome.toUpperCase().replace(/-/g, "_")}`;

/** Os serviços extras com rota (os que publicam porta além do principal). */
export const servicosComRota = (c: ContratoDoApp): string[] => c.servicos.filter((s) => s.rota && s.tipo === "worker").map((s) => s.nome);

const ENTRADA_PADRAO: Record<RuntimeDaImagem, string> = { node: "servidor/index.mjs", python: "servidor/main.py" };

/** Por que o LifeOS não consegue gerar a infra deste contrato, ou `null`. */
export function motivoParaNaoGerar(c: ContratoDoApp): string | null {
  if (c.servidor.runtime === "nenhum" && c.tela.modo === "servidor")
    return "o app não tem servidor nem tela pronta: diga servidor.runtime (node ou python) ou tela.modo (estatico ou build)";
  return null;
}

/** Os serviços do app, o principal primeiro, na ordem do contrato (o `postgres` implícito por último). */
export function servicosDaInfra(c: ContratoDoApp): ServicoDaInfra[] {
  const runtimeDoApp: RuntimeDaImagem = c.servidor.runtime === "python" ? "python" : "node";
  const principal: ServicoDaInfra = {
    nome: SERVICO_PRINCIPAL,
    tipo: "app",
    descricao: c.servidor.runtime === "nenhum" ? "a tela do app" : "o servidor do app",
    runtime: runtimeDoApp,
    ...(c.servidor.runtime === "nenhum" ? { estatico: c.tela.pasta ?? (c.tela.modo === "build" ? "tela/dist" : "tela") } : { entrada: c.servidor.entrada ?? ENTRADA_PADRAO[runtimeDoApp] }),
    ferramentas: [...(c.servidor.ferramentas ?? [])],
    limites: { ...LIMITES_PADRAO.app, ...(c.limites ?? {}) },
    gpu: c.servidor.gpu === true,
    rota: false,
  };
  const extras: ServicoDaInfra[] = c.servicos.map((s) => {
    if (s.tipo === "worker") {
      const runtime = (s.runtime ?? (c.servidor.runtime === "nenhum" ? "node" : c.servidor.runtime)) as RuntimeDaImagem;
      return { nome: s.nome, tipo: "worker", descricao: s.descricao ?? "", runtime, entrada: s.entrada!, ferramentas: [...(s.ferramentas ?? [])], limites: { ...LIMITES_PADRAO.worker, ...(s.limites ?? {}) }, gpu: s.gpu === true, rota: s.rota };
    }
    return { nome: s.nome, tipo: s.tipo, descricao: s.descricao ?? "", ferramentas: [], limites: { ...LIMITES_PADRAO[s.tipo], ...(s.limites ?? {}) }, gpu: false, rota: false };
  });
  if (c.dados.banco === "postgres" && !extras.some((s) => s.tipo === "postgres"))
    extras.push({ nome: "postgres", tipo: "postgres", descricao: "o banco do app", ferramentas: [], limites: { ...LIMITES_PADRAO.postgres }, gpu: false, rota: false });
  return [principal, ...extras];
}

/** Os nomes dos serviços do app (o que a tela mostra antes de o Docker ter os containers). */
export const nomesDosServicos = (c: ContratoDoApp): string[] => servicosDaInfra(c).map((s) => s.nome);

/** Os runtimes de código que o app usa (um Dockerfile para cada). */
const runtimesDe = (ss: ServicoDaInfra[]) => [...new Set(ss.flatMap((s) => (s.runtime && (s.tipo === "app" || s.tipo === "worker") ? [s.runtime] : [])))].sort();

const exigir = (v: string, porque: string) => `\${${v}:?${porque}}`;

function comandoDe(s: ServicoDaInfra): string[] {
  if (s.estatico) return ["node", "infra/estatico.mjs"];
  const entrada = s.entrada!;
  if (s.runtime === "python") {
    if (s.tipo === "worker") return ["python", "-u", entrada];
    // um app ASGI (FastAPI): `servidor/main.py` → uvicorn --app-dir servidor main:app
    const dir = posix.dirname(entrada.replace(/\\/g, "/"));
    const modulo = posix.basename(entrada.replace(/\\/g, "/")).replace(/\.py$/, "");
    return ["uvicorn", "--app-dir", dir, `${modulo}:app`, "--host", "0.0.0.0", "--port", String(PORTA_NO_CONTAINER), "--proxy-headers"];
  }
  return ["node", "--disable-warning=ExperimentalWarning", entrada];
}

function saudeDe(s: ServicoDaInfra): Record<string, unknown> | null {
  const tempos = { interval: "10s", timeout: "3s", retries: 3, start_period: "30s", start_interval: "1s" };
  if (s.tipo === "app" || s.rota) {
    const test =
      s.runtime === "python"
        ? ["CMD", "python", "-c", `import socket; socket.create_connection(('127.0.0.1', ${PORTA_NO_CONTAINER}), 2)`]
        : ["CMD", "node", "-e", `fetch('http://127.0.0.1:${PORTA_NO_CONTAINER}'+(process.env.LIFEOS_BASE||'/')).then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))`];
    return { test, ...tempos };
  }
  if (s.tipo === "redis") return { test: ["CMD", "redis-cli", "ping"], ...tempos, start_period: "10s" };
  if (s.tipo === "postgres") return { test: ["CMD", "pg_isready", "-U", POSTGRES.usuario, "-d", POSTGRES.banco], ...tempos };
  return null;
}

/** O texto do `infra/compose.yaml` do app (sempre o mesmo para o mesmo contrato). */
export function gerarCompose(c: ContratoDoApp): string {
  const ss = servicosDaInfra(c);
  const redis = ss.find((s) => s.tipo === "redis");
  const pg = ss.find((s) => s.tipo === "postgres");
  const comum = (s: ServicoDaInfra) => ({
    restart: "unless-stopped",
    user: "${LIFEOS_UID:-1000}:${LIFEOS_GID:-1000}",
    networks: ["rede"],
    security_opt: ["no-new-privileges:true"],
    mem_limit: s.limites.memoria,
    cpus: s.limites.cpus,
  });
  const services: Record<string, unknown> = {};
  for (const s of ss) {
    if (s.tipo === "app" || s.tipo === "worker") {
      const env: Record<string, string> = {
        ...(s.tipo === "app" || s.rota ? { PORT: String(PORTA_NO_CONTAINER) } : {}),
        LIFEOS_APP: `\${LIFEOS_APP:-${c.slug}}`,
        // um serviço com rota recebe o caminho inteiro do portão: o prefixo dele é /apps/<slug>/<nome>/
        LIFEOS_BASE: `\${LIFEOS_BASE:-/apps/${c.slug}/}${s.rota ? `${s.nome}/` : ""}`,
        LIFEOS_DB: "${LIFEOS_DB:-/dados/app.db}",
        LIFEOS_ARQUIVOS: "${LIFEOS_ARQUIVOS:-/arquivos}",
        // a API do LifeOS para os apps (onda 5.3): só responde ao que o app pediu em `permissoes` e a pessoa concedeu
        LIFEOS_API: "${LIFEOS_API:-}",
        LIFEOS_CHAVE_APP: "${LIFEOS_CHAVE_APP:-}",
        // a internet (onda 3.3): a chave que quem chama as rotas públicas manda em X-API-Key, e quais são elas
        LIFEOS_CHAVE_PUBLICA: "${LIFEOS_CHAVE_PUBLICA:-}",
        LIFEOS_ROTAS_PUBLICAS: "${LIFEOS_ROTAS_PUBLICAS:-}",
        // o cache que sobrevive a recriar o container (os modelos baixados não descem de novo a cada subida)
        XDG_CACHE_HOME: CACHE_NO_CONTAINER,
        HF_HOME: `${CACHE_NO_CONTAINER}/huggingface`,
        ...(s.estatico ? { LIFEOS_TELA: s.estatico } : {}),
        ...(redis ? { REDIS_URL: `redis://${redis.nome}:6379` } : {}),
        ...(pg ? { DATABASE_URL: `postgresql://${POSTGRES.usuario}:${exigir("LIFEOS_PG_SENHA", "o LifeOS dá a senha do banco")}@${pg.nome}:5432/${POSTGRES.banco}` } : {}),
      };
      const deps = ss.filter((x) => x.tipo === "redis" || x.tipo === "postgres");
      const saude = saudeDe(s);
      services[s.nome] = {
        build: { context: "..", dockerfile: `infra/Dockerfile.${s.runtime}`, args: { FERRAMENTAS: s.ferramentas.join(" "), ...(s.gpu ? { GPU: "1" } : {}) } },
        command: comandoDe(s),
        ...comum(s),
        environment: env,
        // os segredos (onda 3.4, `segredo-app.ts`): o compose lê o arquivo; o valor nunca passa pela ponte nem fica aqui
        ...(c.segredos.length ? { env_file: [{ path: exigir("LIFEOS_SEGREDOS", "o LifeOS dá o arquivo dos segredos"), required: true }] } : {}),
        extra_hosts: ["host.docker.internal:host-gateway"],
        volumes: [`${exigir("LIFEOS_PASTA_DADOS", "o LifeOS dá a pasta de dados")}:/dados`, `${exigir("LIFEOS_PASTA_ARQUIVOS", "o LifeOS dá a pasta de arquivos")}:/arquivos`, `${exigir("LIFEOS_PASTA_CACHE", "o LifeOS dá a pasta do cache")}:${CACHE_NO_CONTAINER}`],
        ...(s.tipo === "app" ? { ports: [`127.0.0.1:${exigir("LIFEOS_PORTA", "o LifeOS escolhe a porta")}:${PORTA_NO_CONTAINER}`] } : {}),
        ...(s.rota ? { ports: [`127.0.0.1:${exigir(variavelDaPorta(s.nome), `o LifeOS escolhe a porta do serviço ${s.nome}`)}:${PORTA_NO_CONTAINER}`] } : {}),
        ...(deps.length ? { depends_on: Object.fromEntries(deps.map((d) => [d.nome, { condition: "service_healthy" }])) } : {}),
        ...(saude ? { healthcheck: saude } : {}),
      };
    } else if (s.tipo === "redis") {
      services[s.nome] = {
        image: IMAGENS.redis,
        command: ["redis-server", "--appendonly", "yes", "--save", ""],
        ...comum(s),
        volumes: [`${exigir("LIFEOS_PASTA_REDIS", "o LifeOS dá a pasta do redis")}:/data`],
        healthcheck: saudeDe(s),
      };
    } else {
      services[s.nome] = {
        image: IMAGENS.postgres,
        ...comum(s),
        environment: {
          POSTGRES_USER: POSTGRES.usuario,
          POSTGRES_DB: POSTGRES.banco,
          POSTGRES_PASSWORD: exigir("LIFEOS_PG_SENHA", "o LifeOS dá a senha do banco"),
          PGDATA: "/var/lib/postgresql/data",
        },
        volumes: [`${exigir("LIFEOS_PASTA_POSTGRES", "o LifeOS dá a pasta do postgres")}:/var/lib/postgresql/data`],
        healthcheck: saudeDe(s),
      };
    }
  }
  const tipo = ss.length > 1 ? `guarda-chuva (${ss.map((s) => s.nome).join(", ")})` : "simples (um serviço)";
  const cabecalho = [
    `# ${MARCA} a partir do lifeos-app.json (ponte/src/apps/infra.ts). Tipo: ${tipo}.`,
    "# Para escrever à mão: tire esta primeira linha (ou ponha \"infra\": \"manual\" no contrato) e o LifeOS não mexe mais.",
    "# Quem sobe é o LifeOS, com o projeto lifeos-<slug> e estas variáveis:",
    "#   LIFEOS_PORTA  a porta em 127.0.0.1 do serviço app, que o portão usa (escolhida pelo LifeOS, nunca mostrada)",
    ...ss.filter((s) => s.rota).map((s) => `#   ${variavelDaPorta(s.nome)}  a porta em 127.0.0.1 do serviço ${s.nome}, que o portão leva a /apps/<slug>/${s.nome}/`),
    "#   LIFEOS_REDE   a rede só deste app (lifeos-<slug>-rede)",
    "#   LIFEOS_BASE   o prefixo do app no portão (/apps/<slug>/); LIFEOS_APP, o slug",
    "#   LIFEOS_PASTA_DADOS, LIFEOS_PASTA_ARQUIVOS  as pastas do app na máquina, montadas em /dados e /arquivos",
    "#   LIFEOS_PASTA_CACHE  o cache do app na máquina (modelos baixados), montado em /cache; fica fora da exportação",
    ...(ss.some((s) => s.gpu) ? [`#   A placa de vídeo (${ss.filter((s) => s.gpu).map((s) => s.nome).join(", ")}): está no compose.gpu.yaml, que o LifeOS junta quando a máquina tem NVIDIA`] : []),
    ...(redis ? ["#   LIFEOS_PASTA_REDIS  a pasta do redis na máquina (a fila sobrevive a desligar)"] : []),
    ...(pg ? ["#   LIFEOS_PASTA_POSTGRES, LIFEOS_PG_SENHA  a pasta do banco na máquina e a senha (os serviços recebem DATABASE_URL)"] : []),
    "#   LIFEOS_UID, LIFEOS_GID  o dono das pastas: os containers rodam com ele",
    "#   LIFEOS_API, LIFEOS_CHAVE_APP  a API do LifeOS para os apps e a chave deste app",
    "#   LIFEOS_CHAVE_PUBLICA, LIFEOS_ROTAS_PUBLICAS  a chave que quem chama pela internet manda em X-API-Key e as rotas",
    "#                 públicas do contrato (separadas por vírgula): o servidor do app confere a chave nelas",
    ...(c.segredos.length ? [`#   LIFEOS_SEGREDOS  o arquivo dos segredos (${c.segredos.map((x) => x.nome).join(", ")}), preenchidos na tela do app; vira variável nos serviços`] : []),
  ];
  return `${cabecalho.join("\n")}\n${stringify({ services, networks: { rede: { name: exigir("LIFEOS_REDE", "o LifeOS dá o nome da rede") } } }, { lineWidth: 0 })}`;
}

/** O complemento do compose com a placa de vídeo NVIDIA para os serviços com `gpu: true`, ou `null` se nenhum pede. */
export function gerarComposeGpu(c: ContratoDoApp): string | null {
  const ss = servicosDaInfra(c).filter((s) => s.gpu);
  if (!ss.length) return null;
  const placa = { deploy: { resources: { reservations: { devices: [{ driver: "nvidia", count: "all", capabilities: ["gpu"] }] } } } };
  const services = Object.fromEntries(ss.map((s) => [s.nome, { ...placa, environment: { NVIDIA_VISIBLE_DEVICES: "all", NVIDIA_DRIVER_CAPABILITIES: "compute,utility" } }]));
  return [
    `# ${MARCA} a partir do lifeos-app.json (ponte/src/apps/infra.ts): a placa de vídeo para ${ss.map((s) => s.nome).join(", ")}.`,
    "# O LifeOS junta este arquivo ao compose.yaml só quando o Docker da máquina tem o runtime da NVIDIA.",
    stringify({ services }, { lineWidth: 0 }),
  ].join("\n");
}

/** O Dockerfile da imagem padrão do LifeOS para o runtime (as ferramentas, como o ffmpeg, chegam no build arg). */
export function gerarDockerfile(runtime: RuntimeDaImagem): string {
  const ferramentas = [
    'ARG FERRAMENTAS=""',
    'RUN if [ -n "$FERRAMENTAS" ]; then apt-get update && apt-get install -y --no-install-recommends $FERRAMENTAS && rm -rf /var/lib/apt/lists/*; fi',
  ];
  if (runtime === "node")
    return [
      `# ${MARCA} (ponte/src/apps/infra.ts): a imagem Node 22 dos apps. O comando de cada serviço está no compose.yaml.`,
      "# Para escrever à mão: tire esta primeira linha e o LifeOS não mexe mais (exceto com \"infra\": \"gerada\").",
      `FROM ${IMAGENS.node}`,
      ...ferramentas,
      "WORKDIR /app",
      "COPY . .",
      "RUN if [ -f package.json ]; then if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi; fi",
      `ENV NODE_ENV=production PORT=${PORTA_NO_CONTAINER}`,
      `EXPOSE ${PORTA_NO_CONTAINER}`,
      "",
    ].join("\n");
  return [
    `# ${MARCA} (ponte/src/apps/infra.ts): a imagem Python 3.12 com uv dos apps. O comando de cada serviço está no compose.yaml.`,
    "# Para escrever à mão: tire esta primeira linha e o LifeOS não mexe mais (exceto com \"infra\": \"gerada\").",
    `FROM ${IMAGENS.python}`,
    ...ferramentas,
    "RUN pip install --no-cache-dir uv",
    "WORKDIR /app",
    "COPY . .",
    `ENV UV_PROJECT_ENVIRONMENT=/app/.venv UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 PYTHONUNBUFFERED=1 PATH="/app/.venv/bin:$PATH" PORT=${PORTA_NO_CONTAINER}`,
    "RUN if [ -f pyproject.toml ]; then if [ -f uv.lock ]; then uv sync --frozen --no-dev; else uv sync --no-dev; fi; \\",
    "    elif [ -f requirements.txt ]; then uv venv /app/.venv && uv pip install --python /app/.venv/bin/python -r requirements.txt; \\",
    "    else uv venv /app/.venv; fi",
    "# com gpu: true no contrato, as bibliotecas CUDA 12 e cuDNN 9 (as do PyTorch, do CTranslate2/faster-whisper) no ambiente",
    'ARG GPU=""',
    'RUN if [ -n "$GPU" ]; then uv pip install --python /app/.venv/bin/python "nvidia-cublas-cu12>=12,<13" "nvidia-cudnn-cu12>=9,<10"; fi',
    'ENV LD_LIBRARY_PATH="/app/.venv/lib/python3.12/site-packages/nvidia/cublas/lib:/app/.venv/lib/python3.12/site-packages/nvidia/cudnn/lib"',
    `EXPOSE ${PORTA_NO_CONTAINER}`,
    "",
  ].join("\n");
}

/** O que fica fora da imagem (o `<Dockerfile>.dockerignore` ao lado de cada Dockerfile). */
export function gerarIgnorados(): string {
  return [`# ${MARCA} (ponte/src/apps/infra.ts): o que não entra na imagem do app.`, ".git", "**/node_modules", "**/.venv", "**/__pycache__", "spec", "plan", ""].join("\n");
}

/** O servidor estático padrão do LifeOS (o principal de um app sem servidor): a pasta `LIFEOS_TELA` embaixo de `LIFEOS_BASE`. */
export function gerarEstatico(): string {
  return `// ${MARCA} (ponte/src/apps/infra.ts): o servidor estático padrão, para um app sem servidor. Serve a pasta
// LIFEOS_TELA embaixo de LIFEOS_BASE; um caminho sem arquivo devolve o index.html (as rotas da tela).
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const PORTA = Number(process.env.PORT || ${PORTA_NO_CONTAINER});
const BASE = (process.env.LIFEOS_BASE || "/").replace(/\\/?$/, "/");
const RAIZ = join(process.cwd(), process.env.LIFEOS_TELA || "tela");
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };
const arquivo = (c) => { try { return statSync(c).isFile() ? c : null; } catch { return null; } };

createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  let caminho = decodeURIComponent(url.pathname);
  caminho = caminho.startsWith(BASE) ? caminho.slice(BASE.length) : caminho.replace(/^\\//, "");
  const alvo = normalize(join(RAIZ, caminho));
  const achado = (alvo.startsWith(RAIZ) && (arquivo(alvo) || arquivo(join(alvo, "index.html")))) || arquivo(join(RAIZ, "index.html"));
  if (!achado) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); res.end("A tela do app ainda não foi gerada."); return; }
  res.writeHead(200, { "content-type": TIPOS[extname(achado).toLowerCase()] || "application/octet-stream", "cache-control": achado.endsWith(".html") ? "no-store" : "public, max-age=300" });
  createReadStream(achado).pipe(res);
}).listen(PORTA, "0.0.0.0", () => console.log(\`tela de \${RAIZ} em \${BASE}, porta \${PORTA}\`));
`;
}

/** Todos os arquivos do `infra/` gerado, pelo caminho relativo à pasta do app. */
export function arquivosDaInfra(c: ContratoDoApp): Record<string, string> {
  const ss = servicosDaInfra(c);
  const arquivos: Record<string, string> = { [ARQUIVO_COMPOSE]: gerarCompose(c) };
  const gpu = gerarComposeGpu(c);
  if (gpu) arquivos[ARQUIVO_COMPOSE_GPU] = gpu;
  for (const r of runtimesDe(ss)) {
    arquivos[join(PASTA_DA_INFRA, `Dockerfile.${r}`)] = gerarDockerfile(r);
    arquivos[join(PASTA_DA_INFRA, `Dockerfile.${r}.dockerignore`)] = gerarIgnorados();
  }
  if (ss.some((s) => s.estatico)) arquivos[join(PASTA_DA_INFRA, "estatico.mjs")] = gerarEstatico();
  return arquivos;
}

/** O arquivo foi gerado pelo LifeOS (a marca na primeira linha)? */
export function ehGerado(arquivo: string): boolean {
  try {
    return (readFileSync(arquivo, "utf8").split("\n", 1)[0] ?? "").includes(MARCA);
  } catch {
    return false;
  }
}

/** O que fazer com o `infra/` antes de subir: gerar (ou refazer) ou manter o que está lá. */
export function decidirInfra(pastaDoApp: string, c: ContratoDoApp): "gerar" | "manter" {
  if (c.infra === "manual") return "manter";
  if (c.infra === "gerada") return "gerar";
  const compose = join(pastaDoApp, ARQUIVO_COMPOSE);
  return !existsSync(compose) || ehGerado(compose) ? "gerar" : "manter";
}

/** Por que o app não pode subir por falta do `infra/compose.yaml`, ou `null` (ele existe, ou o LifeOS gera). */
export function motivoDaInfra(pastaDoApp: string, c: ContratoDoApp): string | null {
  if (decidirInfra(pastaDoApp, c) === "manter") return existsSync(join(pastaDoApp, ARQUIVO_COMPOSE)) ? null : `falta o ${ARQUIVO_COMPOSE} (o contrato diz "infra": "manual")`;
  const m = motivoParaNaoGerar(c);
  return m ? `falta o ${ARQUIVO_COMPOSE} e o LifeOS não consegue gerar: ${m}` : null;
}

/**
 * Antes de subir: gera o `infra/` quando é o caso (`decidirInfra`) e devolve o que escreveu (só os arquivos que
 * mudaram). Um Dockerfile escrito à mão fica, exceto com `infra: "gerada"`. Lança com o motivo se não dá para gerar.
 */
export function prepararInfra(pastaDoApp: string, c: ContratoDoApp): { decisao: "gerar" | "manter"; escritos: string[] } {
  const decisao = decidirInfra(pastaDoApp, c);
  if (decisao === "manter") {
    const m = motivoDaInfra(pastaDoApp, c);
    if (m) throw new Error(m);
    return { decisao, escritos: [] };
  }
  const m = motivoParaNaoGerar(c);
  if (m) throw new Error(m);
  const escritos: string[] = [];
  for (const [rel, conteudo] of Object.entries(arquivosDaInfra(c))) {
    const alvo = join(pastaDoApp, rel);
    if (existsSync(alvo)) {
      if (rel !== ARQUIVO_COMPOSE && c.infra !== "gerada" && !ehGerado(alvo)) continue;
      if (readFileSync(alvo, "utf8") === conteudo) continue;
    }
    mkdirSync(dirname(alvo), { recursive: true });
    const tmp = `${alvo}.${process.pid}.tmp`;
    writeFileSync(tmp, conteudo);
    renameSync(tmp, alvo);
    escritos.push(rel);
  }
  // tirou o gpu do contrato: o complemento gerado sai junto
  const gpu = join(pastaDoApp, ARQUIVO_COMPOSE_GPU);
  if (!gerarComposeGpu(c) && existsSync(gpu) && ehGerado(gpu)) {
    rmSync(gpu);
    escritos.push(ARQUIVO_COMPOSE_GPU);
  }
  return { decisao, escritos };
}
