import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";

/**
 * A conferência de segurança de um `infra/` escrito à mão (docs/reestruturacao/spec.md §10; onda 8.2).
 *
 * O compose gerado pelo LifeOS (`infra.ts`) já nasce seguro. O escrito à mão (`"infra": "manual"`, ou sem a marca
 * "Gerado pelo LifeOS") passa antes de subir, e na importação, por `docker compose config` (`docker.ts`,
 * `configuracao`: a estrutura já resolvida, sem o `environment`, que pode ter chaves) e por `motivosDaInfra`, que
 * recusa, com o motivo:
 * - container `privileged`, capacidade a mais (`cap_add` fora das que o Docker já dá), `devices`, `security_opt` que
 *   desliga a proteção (`unconfined`, `label:disable`), `pid`/`ipc`/`uts`/`userns_mode`/`cgroup: host`,
 *   `use_api_socket`, `provider` (roda um programa na máquina) e gancho `privileged`;
 * - montar o socket do Docker, a raiz `/`, a pasta pessoal (`$HOME`) ou uma pasta acima dela, pastas do sistema, o
 *   cofre, as pastas do LifeOS (dados, configuração, a pasta dos apps) ou de outro app, e as chaves da máquina
 *   (`~/.ssh`, `~/.claude`…); vale para os volumes, o `device` de um volume nomeado, os `secrets`/`configs` de
 *   arquivo, o `env_file` e o contexto do build (que entra inteiro na imagem);
 * - publicar porta fora de `127.0.0.1` (sem endereço, o Docker abre em `0.0.0.0`, para a rede toda);
 * - sair da rede do app: `network_mode` `host`, `bridge` ou `container:`, rede `external`, rede com o nome de fora do
 *   projeto, `volumes_from` de outro container, volume `external`; e o build com `network: host`, `privileged` ou
 *   `entitlements`.
 *
 * O app pode montar só a própria pasta (o código) e as subpastas da sua pasta de dados (`dados/`, `arquivos/`…),
 * nunca os arquivos da raiz dela (os segredos, a chave da API, as permissões).
 */

/** O que o app pode e o que é dos outros. */
export interface LimitesDoApp {
  /** O projeto Compose (`lifeos-<slug>`): as redes do app começam com ele. */
  projeto: string;
  /** A pasta do código do app. */
  pastaDoApp: string;
  /** `<pastaDeDados>/apps/<slug>/`: as subpastas podem ser montadas; os arquivos da raiz, não. */
  pastaDeDadosDoApp: string;
  /** O `segredos.env` do app (o único arquivo de fora da pasta do app que o `env_file` pode ler). */
  arquivoDosSegredos: string;
  /** As pastas do LifeOS: o cofre, os dados, a configuração, a pasta dos apps. */
  cofre: string;
  pastaDeDados: string;
  pastaDeConfig: string;
  pastaDosApps: string;
  /** A pasta pessoal (padrão: `$HOME`). */
  casa?: string;
}

/** As capacidades que o Docker já dá a todo container: pedir de novo não muda nada. */
const CAPACIDADES_PADRAO = new Set([
  "CHOWN",
  "DAC_OVERRIDE",
  "FSETID",
  "FOWNER",
  "MKNOD",
  "NET_RAW",
  "SETGID",
  "SETUID",
  "SETFCAP",
  "SETPCAP",
  "NET_BIND_SERVICE",
  "SYS_CHROOT",
  "KILL",
  "AUDIT_WRITE",
]);

/** Os arquivos da raiz da pasta de dados do app, que o container nunca vê. */
const ARQUIVOS_RESERVADOS = new Set(["segredos.env", "chave-da-api", "chave-publica", "permissoes.json", "postgres.senha"]);

/** Pastas do sistema que nunca entram (nem o que está dentro). */
const SISTEMA = ["/etc", "/proc", "/sys", "/dev", "/boot", "/root", "/run", "/var/run", "/var/lib/docker", "/var/lib/containerd", "/snap"];
/** Pastas grandes demais para montar inteiras (o que está dentro pode, se não cair em outra regra). */
const SISTEMA_INTEIRO = ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/var", "/home", "/mnt", "/opt", "/srv", "/media"];
/** Chaves e configurações da pessoa, na pasta pessoal. */
const DA_CASA = [".ssh", ".gnupg", ".aws", ".azure", ".kube", ".docker", ".claude", ".claude.json", ".config", ".local/share/lifeos", ".git-credentials", ".netrc", ".npmrc", ".pypirc", "lifeos", "lifeos-apps"];

const dentro = (p: string, pasta: string) => {
  const r = relative(pasta, p);
  return r === "" || (!r.startsWith("..") && !isAbsolute(r));
};
/** `p` é `pasta` ou está acima dela (montar `p` mostra `pasta`). */
const acima = (p: string, pasta: string) => dentro(pasta, p);

/** O caminho e, se existe, o caminho de verdade (um link para o cofre conta como o cofre). */
function formas(p: string): string[] {
  const r = resolve(p);
  try {
    const real = realpathSync(r);
    return real === r ? [r] : [r, real];
  } catch {
    return [r];
  }
}

const ehSocket = (p: string) => /(^|\/)(docker|containerd|podman|dockershim|cri-dockerd)\.sock$/.test(p) || /(^|\/)docker\.sock(\/|$)/.test(p);

/**
 * Por que o app não pode montar (ou ler) este caminho da máquina, ou `null`. `arquivo`: um arquivo lido pelo compose
 * (`env_file`, `secrets`), que pode ser o `segredos.env` do próprio app.
 */
export function motivoDoCaminho(origem: string, l: LimitesDoApp, o: { arquivo?: boolean } = {}): string | null {
  if (!origem || !isAbsolute(origem)) return null;
  const casa = resolve(l.casa ?? process.env.HOME ?? homedir());
  const dadosDoApp = resolve(l.pastaDeDadosDoApp);
  for (const p of formas(origem)) {
    if (ehSocket(p)) return `monta o socket do Docker (${p}), que dá controle de toda a máquina`;
    if (p === "/") return "monta a raiz da máquina (/)";
  }
  const fs = formas(origem);
  const p = fs[0]!;
  const real = fs[1] ?? p;
  const vale = (x: string) => {
    // a pasta do próprio app (o código) e as subpastas da pasta de dados dele
    if (dentro(x, resolve(l.pastaDoApp))) return true;
    if (o.arquivo && x === resolve(l.arquivoDosSegredos)) return true;
    if (dentro(x, dadosDoApp) && x !== dadosDoApp) return !ARQUIVOS_RESERVADOS.has(relative(dadosDoApp, x).split("/")[0]!);
    return false;
  };
  if (vale(p) && vale(real)) return null;
  for (const x of [...new Set([p, real])].filter((y) => !vale(y))) {
    if (dentro(x, dadosDoApp)) return `monta a raiz da pasta de dados do app (${x}), onde ficam os segredos e a chave da API: monte só as subpastas (dados/, arquivos/)`;
    if (acima(x, casa)) return `monta a pasta pessoal inteira (${x})`;
    if (dentro(x, resolve(l.cofre)) || acima(x, resolve(l.cofre)) || dentro(x, join(casa, "lifeos")) || acima(x, join(casa, "lifeos")))
      return `monta o cofre (${x}): as notas da pessoa nunca entram num container; o app pede o que precisa pelas permissões (notas:<pasta>)`;
    if (dentro(x, resolve(l.pastaDosApps)) || acima(x, resolve(l.pastaDosApps))) return `monta a pasta de outros apps (${x}): cada app só vê a própria pasta`;
    if (dentro(x, resolve(l.pastaDeDados)) || acima(x, resolve(l.pastaDeDados))) return `monta os dados do LifeOS (${x}), com os segredos e as chaves dos outros apps`;
    if (dentro(x, resolve(l.pastaDeConfig)) || acima(x, resolve(l.pastaDeConfig))) return `monta a configuração do LifeOS (${x})`;
    for (const d of DA_CASA) if (dentro(x, join(casa, d))) return `monta ${join(casa, d)}, com chaves e configurações da pessoa`;
    for (const s of SISTEMA) if (dentro(x, s)) return `monta uma pasta do sistema (${x})`;
    for (const s of SISTEMA_INTEIRO) if (x === s || (s === "/mnt" && /^\/mnt\/[^/]+\/?$/.test(x))) return `monta uma pasta do sistema inteira (${x})`;
  }
  if (o.arquivo) return `lê um arquivo de fora da pasta do app (${p})`;
  return null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const texto = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/**
 * Os motivos para recusar o compose (já resolvido pelo `docker compose config --format json`). Vazio = pode subir.
 * Cada motivo começa pelo serviço e diz o que ele pede.
 */
export function motivosDaInfra(modelo: unknown, l: LimitesDoApp): string[] {
  const m = obj(modelo);
  const motivos: string[] = [];
  const servicos = obj(m.services);
  const redes = obj(m.networks);
  const volumes = obj(m.volumes);
  const nomesDosServicos = new Set(Object.keys(servicos));
  const daRede = (nome: string) => nome.startsWith(`${l.projeto}-`) || nome.startsWith(`${l.projeto}_`);
  const arquivoDe = (grupo: "secrets" | "configs", nome: string) => texto(obj(obj(m[grupo])[nome]).file);

  for (const [nome, bruto] of Object.entries(servicos)) {
    const s = obj(bruto);
    const diz = (o: string) => motivos.push(`o serviço ${nome} ${o}`);
    if (s.privileged === true) diz("pede privileged (acesso total à máquina)");
    for (const c of lista(s.cap_add).map((x) => texto(x).toUpperCase().replace(/^CAP_/, ""))) if (!CAPACIDADES_PADRAO.has(c)) diz(`pede a capacidade ${c} (cap_add), que dá poder sobre a máquina`);
    for (const k of ["pid", "ipc", "uts", "userns_mode", "cgroup"] as const) {
      const v = texto(s[k]);
      if (v === "host") diz(`usa ${k}: host (enxerga a máquina)`);
      else if (v.startsWith("container:")) diz(`usa ${k}: ${v} (entra num container de fora do app)`);
    }
    const modo = texto(s.network_mode);
    if (modo && modo !== "none" && !(modo.startsWith("service:") && nomesDosServicos.has(modo.slice(8))))
      diz(modo === "host" ? "usa network_mode: host (fica na rede da máquina, fora da rede do app)" : `usa network_mode: ${modo} (sai da rede do app)`);
    if (lista(s.devices).length) diz("monta dispositivos da máquina (devices)");
    if (lista(s.device_cgroup_rules).length) diz("libera dispositivos da máquina (device_cgroup_rules)");
    for (const o of lista(s.security_opt).map(texto)) if (/unconfined|label[:=]disable|systempaths/i.test(o)) diz(`desliga uma proteção do Docker (security_opt: ${o})`);
    if (s.use_api_socket === true) diz("pede o socket do Docker (use_api_socket)");
    if (s.provider !== undefined) diz("usa provider (roda um programa fora do container, na máquina)");
    for (const g of [...lista(s.post_start), ...lista(s.pre_stop)]) if (obj(g).privileged === true) diz("tem um gancho (post_start/pre_stop) com privileged");
    for (const v of lista(s.volumes_from).map(texto)) if (v.startsWith("container:")) diz(`usa volumes_from: ${v} (os volumes de um container de fora do app)`);

    // as portas: só em 127.0.0.1
    for (const p of lista(s.ports)) {
      const po = obj(p);
      const ip = texto(po.host_ip);
      if (ip === "127.0.0.1") continue;
      const qual = texto(po.published) || texto(po.target) || "?";
      diz(`publica a porta ${qual} em ${ip || "0.0.0.0"} (aberta para a rede): publique só em 127.0.0.1 (ex.: "127.0.0.1:\${LIFEOS_PORTA}:8080")`);
    }

    // as redes: só as do projeto, nunca uma de fora
    for (const r of Array.isArray(s.networks) ? s.networks.map(texto) : Object.keys(obj(s.networks))) {
      const def = obj(redes[r]);
      const nomeDaRede = texto(def.name) || `${l.projeto}_${r}`;
      if (def.external === true || def.external === "true") diz(`entra na rede ${nomeDaRede}, de fora do app (external): cada app fica na rede só dele`);
      else if (!daRede(nomeDaRede)) diz(`entra na rede ${nomeDaRede}, que não é deste app: cada app fica na rede só dele (${l.projeto}-rede)`);
    }

    // os volumes
    for (const v of lista(s.volumes)) {
      const vo = obj(v);
      const tipo = texto(vo.type);
      const origem = texto(vo.source);
      if (tipo === "bind") {
        const mt = motivoDoCaminho(origem, l);
        if (mt) diz(mt);
      } else if (tipo === "volume" && origem) {
        const def = obj(volumes[origem]);
        if (def.external === true || def.external === "true") diz(`usa o volume ${texto(def.name) || origem}, de fora do app (external)`);
        const dispositivo = texto(obj(def.driver_opts).device);
        const mt = dispositivo ? motivoDoCaminho(dispositivo, l) : null;
        if (mt) diz(`${mt} (pelo volume ${origem})`);
      } else if (tipo === "npipe") diz("monta um npipe da máquina");
    }
    for (const grupo of ["secrets", "configs"] as const) {
      for (const x of lista(s[grupo])) {
        const arq = arquivoDe(grupo, texto(obj(x).source) || texto(x));
        const mt = arq ? motivoDoCaminho(arq, l, { arquivo: true }) : null;
        if (mt) diz(`${mt} (em ${grupo})`);
      }
    }
    for (const e of lista(s.env_file)) {
      const arq = texto(obj(e).path) || texto(e);
      const mt = arq ? motivoDoCaminho(arq, l, { arquivo: true }) : null;
      if (mt) diz(`${mt} (no env_file)`);
    }

    // o build: o contexto entra inteiro na imagem
    const b = obj(s.build);
    if (Object.keys(b).length) {
      const contextos = [texto(b.context), ...Object.values(obj(b.additional_contexts)).map(texto)].filter((c) => c && isAbsolute(c));
      for (const c of contextos) if (!dentro(resolve(c), resolve(l.pastaDoApp))) diz(`constrói a imagem com uma pasta de fora do app (${c}), que entraria inteira na imagem`);
      if (texto(b.network) === "host") diz("constrói a imagem na rede da máquina (build.network: host)");
      if (b.privileged === true) diz("constrói a imagem com privileged");
      if (lista(b.entitlements).length) diz(`pede permissões a mais no build (entitlements: ${lista(b.entitlements).map(texto).join(", ")})`);
      for (const x of lista(b.secrets)) {
        const arq = arquivoDe("secrets", texto(obj(x).source) || texto(x));
        const mt = arq ? motivoDoCaminho(arq, l, { arquivo: true }) : null;
        if (mt) diz(`${mt} (nos secrets do build)`);
      }
    }
  }
  return [...new Set(motivos)];
}

/** Tira do modelo o que pode ter valor de segredo (o `environment`, os `args` do build, o conteúdo de secrets e configs). */
export function soAEstrutura(modelo: unknown): Obj {
  const m = { ...obj(modelo) };
  const servicos: Obj = {};
  for (const [nome, bruto] of Object.entries(obj(m.services))) {
    const { environment: _e, ...s } = obj(bruto);
    if (s.build && typeof s.build === "object") {
      const { args: _a, ...b } = obj(s.build);
      s.build = b;
    }
    servicos[nome] = s;
  }
  m.services = servicos;
  for (const grupo of ["secrets", "configs"]) {
    const g: Obj = {};
    for (const [nome, bruto] of Object.entries(obj(m[grupo]))) {
      const { content: _c, environment: _e, ...x } = obj(bruto);
      g[nome] = x;
    }
    if (m[grupo]) m[grupo] = g;
  }
  return m;
}

/** Tira de um texto (a mensagem de erro do docker) os valores das variáveis dadas (as chaves, a senha do banco). */
export function semValores(t: string, env: Record<string, string>): string {
  let s = t;
  for (const v of Object.values(env).filter((x) => x && x.length >= 6).sort((a, b) => b.length - a.length)) s = s.split(v).join("•••");
  return s;
}

/** A mensagem para a tela quando o compose escrito à mão pede algo perigoso. */
export function mensagemDaInfraPerigosa(nome: string, motivos: string[]): string {
  return `O LifeOS não sobe ${nome}: o infra/compose.yaml (escrito à mão) pede ao Docker o que não é seguro:\n- ${motivos.join("\n- ")}\nTire isso do compose (ou apague o infra/ e deixe o LifeOS gerar um seguro, pelo /subir-app).`;
}
