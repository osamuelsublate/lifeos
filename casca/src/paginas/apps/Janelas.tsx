// As janelas de Apps, com a Janela do kit: a ajuda "?", Importar (um .zip, uma pasta ou um git, com o resumo antes de
// instalar), e as da tela do app plugin: Internet (o túnel único), Permissões, Segredos e o menu Exportar. As mesmas
// rotas e regras de paginas/_apps-importar.js, da casca antiga _apps-permissoes.js, _apps-segredo.js e o painel Internet
// de _apps-plugin.js.
import { Janela, useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ic } from "../../icones.tsx";
import { ponte } from "../../ponte.ts";
import { ir } from "../../rotas.ts";
import { recarregarApps } from "./dados.ts";

const Titulo = ({ ic, children }: { ic: string; children: ReactNode }) => (
  <span className="linha-flex">
    <Ic n={ic} />
    {children}
  </span>
);
const Lendo = () => (
  <p className="p suave">
    <Ic n="giro" className="st gira" /> Lendo…
  </p>
);
function useCopiar() {
  const avisar = useAvisos();
  return (texto: string, aviso: string) => {
    const nao = () => avisar("Não deu para copiar: selecione o texto e copie.", { erro: true, duracao: 4000 });
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texto).then(() => avisar(aviso), nao);
    else nao();
  };
}

// ====================================================================================================== a ajuda "?"
export function AjudaDosApps({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  return (
    <Janela
      aberta={aberta}
      aoFechar={aoFechar}
      grande
      titulo={<Titulo ic="ajuda">Do que um app é feito</Titulo>}
      rodape={
        <button className="btn pri" onClick={aoFechar}>
          Entendi
        </button>
      }
    >
      <div className="pilha g" id="ap-ajuda-corpo">
        <div className="apps-partes g">
          <div>
            <Ic n="monitor" />
            <b>Uma tela</b>
            <span className="suave">Feita com o kit do LifeOS, com a mesma cara e o mesmo tema. É o que você abre aqui e o cartão que aparece no Início.</span>
          </div>
          <div>
            <Ic n="database" />
            <b>Uma API e um banco só dele</b>
            <span className="suave">Os dados do app (lançamentos, treinos, plantas…) ficam no banco do app. Um app não vê o de outro nem as suas notas, a não ser o que você permitir.</span>
          </div>
          <div>
            <Ic n="zap" />
            <b>Um container</b>
            <span className="suave">O LifeOS sobe o app no Docker do seu computador, liga e desliga, mostra os logs e, se você quiser, põe na internet.</span>
          </div>
        </div>
        <div className="apps-escada" aria-label="Como um app nasce">
          <span className="apps-degrau">
            <b>/spec-plan</b>
            <span className="p suave">a entrevista e o plano</span>
          </span>
          <Ic n="chevright" />
          <span className="apps-degrau">
            <b>/construir-app</b>
            <span className="p suave">uma onda do plano por vez</span>
          </span>
          <Ic n="chevright" />
          <span className="apps-degrau on">
            <b>/subir-app</b>
            <span className="p suave">o app no ar, aqui em Apps</span>
          </span>
        </div>
        <p className="suave apps-quando">
          Um app vale quando um assunto <b>pede uma tela e dados próprios</b> e você <b>volta a ele com frequência</b>. Antes disso, uma nota ou um artefato basta.
        </p>
        <p className="suave apps-quando">O que todo mundo tem (Agenda, Diário, E-mail, Memória) já vem no LifeOS, cada um na sua aba: não precisa de app.</p>
      </div>
    </Janela>
  );
}

// ====================================================================================================== importar
const tamanho = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const BANCOS: Record<string, string> = { sqlite: "SQLite", tinydb: "TinyDB", postgres: "Postgres", nenhum: "sem banco" };
const Linha = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <div style={{ display: "flex", gap: 12, padding: "9px 0", borderTop: "1px solid var(--borda)" }}>
    <b style={{ flex: "0 0 108px" }}>{titulo}</b>
    <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
  </div>
);

/** O que o compose escrito à mão pede de perigoso (`perigos` do resumo, onda 8.2): com algum, o "Instalar" recusa. */
const perigosDe = (r: any): string[] => (Array.isArray(r?.perigos) ? r.perigos.filter((x: unknown) => typeof x === "string" && x) : []);

/** A janela "Importar um app": nada é instalado antes de "Instalar"; fechar sem instalar descarta. */
export function JanelaImportar({ aoFechar }: { aoFechar: () => void }) {
  const avisar = useAvisos();
  const [fonte, setFonte] = useState<"zip" | "pasta" | "git">("zip");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [texto, setTexto] = useState("");
  const [resumo, setResumo] = useState<any>(null);
  const [erro, setErro] = useState("");
  /** A recusa do "Instalar" (o compose perigoso, o contrato inválido…), mostrada no resumo e não num aviso que some. */
  const [erroDoInstalar, setErroDoInstalar] = useState("");
  const [pedindo, setPedindo] = useState(false);
  const [soltando, setSoltando] = useState(false);
  const instalado = useRef(false);
  const id = useRef<string | null>(null);
  id.current = resumo?.id ?? null;
  const descartar = () => {
    if (id.current && !instalado.current) ponte.api("DELETE", `/api/apps/importar/${id.current}`).catch(() => {});
  };
  const fechar = () => {
    descartar();
    aoFechar();
  };
  async function ver() {
    if (pedindo) return;
    let corpo: unknown;
    if (fonte === "zip") {
      if (!arquivo) return setErro("Escolha o .zip do app.");
      corpo = arquivo.type ? arquivo : new Blob([arquivo], { type: "application/zip" });
    } else {
      const v = texto.trim();
      if (!v) return setErro(fonte === "pasta" ? "Diga o caminho da pasta." : "Diga o endereço https:// do repositório.");
      corpo = fonte === "pasta" ? { pasta: v } : { git: v };
    }
    setPedindo(true);
    setErro("");
    setErroDoInstalar("");
    try {
      setResumo(await ponte.post("/api/apps/importar", corpo));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setPedindo(false);
    }
  }
  async function instalar() {
    if (pedindo || !resumo || perigosDe(resumo).length) return;
    setPedindo(true);
    setErroDoInstalar("");
    try {
      const r = await ponte.post(`/api/apps/importar/${resumo.id}/instalar`);
      instalado.current = true;
      aoFechar();
      if (r.erro) avisar(`${r.nome} foi instalado, mas não subiu: ${r.erro}`, { erro: true, duracao: 9000 });
      else
        avisar(
          <>
            Instalando {r.nome}: ele fica <b>Ligado</b> em alguns segundos.
          </>,
        );
      void recarregarApps();
      ir(`apps/${r.slug}`);
    } catch (e: any) {
      setPedindo(false);
      if (e.status === 404) {
        setResumo(null);
        setErro(e.message);
        return;
      }
      setErroDoInstalar(e.message || "A ponte não respondeu. Confira se o LifeOS está ligado e tente de novo.");
    }
  }
  const voltar = () => {
    descartar();
    setResumo(null);
    setErroDoInstalar("");
  };
  let corpo: ReactNode;
  if (!resumo) {
    corpo = (
      <div
        className="pilha"
        data-imp=""
        onDragOver={(e) => {
          if (fonte === "zip") {
            e.preventDefault();
            setSoltando(true);
          }
        }}
        onDragLeave={() => setSoltando(false)}
        onDrop={(e) => {
          if (fonte !== "zip") return;
          e.preventDefault();
          setSoltando(false);
          const f = e.dataTransfer?.files?.[0];
          if (f) setArquivo(f);
        }}
      >
        <p className="p suave">Traga o app de um amigo: o .zip que ele exportou de outro LifeOS, uma pasta do seu computador ou um repositório git. Nada é instalado antes de você ver o que o app pede.</p>
        <div className="seg" role="group" aria-label="De onde vem o app">
          {(
            [
              ["zip", "Arquivo .zip"],
              ["pasta", "Pasta"],
              ["git", "Endereço git"],
            ] as const
          ).map(([k, n]) => (
            <button
              key={k}
              type="button"
              data-imp-fonte={k}
              className={fonte === k ? "on" : ""}
              aria-pressed={fonte === k}
              onClick={() => {
                setFonte(k);
                setErro("");
              }}
            >
              {n}
            </button>
          ))}
        </div>
        {fonte === "zip" ? (
          <label
            className={`imp-soltar${soltando ? " on" : ""}`}
            data-imp-soltar=""
            style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: 22, border: "1.5px dashed var(--borda)", borderRadius: 12, cursor: "pointer", textAlign: "center" }}
          >
            <Ic n="fileup" />
            <b data-imp-nome="">{arquivo ? arquivo.name : "Escolha o .zip do app"}</b>
            <span className="p suave">{arquivo ? tamanho(arquivo.size) : "ou solte o arquivo aqui"}</span>
            <input type="file" accept=".zip,application/zip,application/x-zip-compressed" data-imp-arquivo="" hidden onChange={(e) => setArquivo(e.currentTarget.files?.[0] || null)} />
          </label>
        ) : (
          <div>
            <label className="p" htmlFor="imp-texto">
              {fonte === "pasta" ? "O caminho inteiro da pasta" : "O endereço do repositório (só https://)"}
            </label>
            <div className="campo" style={{ marginTop: 6 }}>
              <Ic n={fonte === "pasta" ? "pasta" : "branch"} />
              <input
                type={fonte === "pasta" ? "text" : "url"}
                id="imp-texto"
                data-imp-texto=""
                autoFocus
                value={texto}
                onChange={(e) => setTexto(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void ver();
                  }
                }}
                placeholder={fonte === "pasta" ? "/home/voce/projetos/plantas" : "https://github.com/fulano/plantas"}
                spellCheck={false}
                autoComplete="off"
              />
            </div>
          </div>
        )}
        {erro ? (
          <div className="aviso perigo" role="alert" data-imp-erro="">
            <Ic n="info" className="st perigo" />
            <div style={{ whiteSpace: "pre-line" }}>{erro}</div>
          </div>
        ) : null}
      </div>
    );
  } else {
    const r = resumo;
    const outro = r.instalarComo?.slug !== r.slug;
    const perigos = perigosDe(r);
    // com perigos, o aviso longo da ponte repete a lista: ela vai só no bloco da recusa
    const avisos = (Array.isArray(r.avisos) ? r.avisos : []).filter((a: string) => !(perigos.length && a.startsWith("O LifeOS não instala")));
    corpo = (
      <div className="pilha" data-imp="">
        {perigos.length ? (
          <div className="aviso perigo" role="alert" data-imp-perigos="" style={{ alignItems: "flex-start" }}>
            <Ic n="flag" className="st perigo" />
            <div style={{ minWidth: 0 }}>
              <b>O LifeOS não instala este app.</b> O <code>infra/compose.yaml</code> dele, escrito à mão, pede ao Docker o que não é seguro:
              <ul className="imp-perigos">
                {perigos.map((x) => (
                  <li key={x} data-imp-perigo="">
                    {x}
                  </li>
                ))}
              </ul>
              <p className="p" style={{ margin: "6px 0 0" }}>
                Peça a quem fez o app para tirar isso do compose e importe de novo.
              </p>
            </div>
          </div>
        ) : null}
        <div data-imp-resumo="">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <Ic n={r.icone || "apps"} />
            {r.nome} <span className="p suave">{r.versao}</span>
          </h3>
          <p className="p" style={{ margin: "6px 0 0" }}>
            {r.descricao || "Sem descrição."}
          </p>
        </div>
        {outro ? (
          <div className="aviso atencao" data-imp-outro="">
            <Ic n="info" className="st atencao" />
            <div>
              Você já tem um app com esse nome: este entra como <b>{r.instalarComo?.nome}</b>.
            </div>
          </div>
        ) : null}
        <div>
          <Linha titulo="Tipo">
            {r.tipo === "guarda-chuva" ? (
              <>
                Guarda-chuva: {r.servicos.length} serviços (
                {r.servicos.map((s: any, k: number) => (
                  <span key={s.nome}>
                    {k ? ", " : ""}
                    <code>{s.nome}</code>
                    {s.descricao ? ` ${s.descricao}` : ""}
                  </span>
                ))}
                )
              </>
            ) : (
              "Simples: um container"
            )}
          </Linha>
          <Linha titulo="Banco">{BANCOS[r.banco] || r.banco}</Linha>
          <Linha titulo="Permissões">
            {r.permissoes?.length ? (
              <>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {r.permissoes.map((p: any) => (
                    <li key={p.permissao || p.nome}>
                      <b>{p.nome}</b>
                      <div className="p suave">{p.descricao}</div>
                    </li>
                  ))}
                </ul>
                <p className="p suave" style={{ margin: "6px 0 0" }}>
                  Começam todas desligadas: você liga cada uma em Permissões, na tela do app, se quiser.
                </p>
              </>
            ) : (
              <span className="suave">Não pede nada ao LifeOS.</span>
            )}
          </Linha>
          <Linha titulo="Internet">
            {r.internet?.length ? (
              <>
                Pode receber pedidos da internet em{" "}
                {r.internet.map((x: string, k: number) => (
                  <span key={x}>
                    {k ? ", " : ""}
                    <code>{x}</code>
                  </span>
                ))}
                , só se você ligar a internet do app.
              </>
            ) : (
              <span className="suave">Não usa a internet.</span>
            )}
          </Linha>
          <Linha titulo="Segredos">
            {r.segredos?.length ? (
              <>
                {r.segredos.map((x: string, k: number) => (
                  <span key={x}>
                    {k ? ", " : ""}
                    <code>{x}</code>
                  </span>
                ))}
                <div className="p suave">Você preenche os valores depois, na tela do app.</div>
              </>
            ) : (
              <span className="suave">Nenhum.</span>
            )}
          </Linha>
          <Linha titulo="Dados">
            {r.dados?.vem ? (
              `Vem com dados: ${r.dados.arquivos} ${r.dados.arquivos === 1 ? "arquivo" : "arquivos"} (${tamanho(r.dados.tamanho)}).`
            ) : (
              <span className="suave">Sem dados: o app começa vazio.</span>
            )}
          </Linha>
          <Linha titulo="Tamanho">{`${r.arquivos} ${r.arquivos === 1 ? "arquivo" : "arquivos"} (${tamanho(r.tamanho)})`}</Linha>
        </div>
        {avisos.map((a: string) => (
          <div key={a} className="aviso atencao" data-imp-aviso="">
            <Ic n="flag" className="st atencao" />
            <div style={{ whiteSpace: "pre-line", minWidth: 0, overflowWrap: "anywhere" }}>{a}</div>
          </div>
        ))}
        {erroDoInstalar ? (
          <div className="aviso perigo" role="alert" data-imp-erro-instalar="">
            <Ic n="info" className="st perigo" />
            <div style={{ whiteSpace: "pre-line", minWidth: 0, overflowWrap: "anywhere" }}>
              <b>Não deu para instalar.</b> {erroDoInstalar}
            </div>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <Janela
      aberta
      aoFechar={fechar}
      titulo={<Titulo ic="fileup">Importar um app</Titulo>}
      rodape={
        resumo ? (
          <>
            <button className="btn" data-imp-voltar="" disabled={pedindo} onClick={voltar}>
              <Ic n="arrowleft" />
              Voltar
            </button>
            <button className="btn" onClick={fechar}>
              Cancelar
            </button>
            <button
              className="btn pri"
              data-imp-instalar=""
              disabled={pedindo || perigosDe(resumo).length > 0}
              title={perigosDe(resumo).length ? "O LifeOS não instala um app que pede ao Docker o que não é seguro" : undefined}
              aria-busy={pedindo || undefined}
              onClick={() => void instalar()}
            >
              <Ic n={pedindo ? "giro" : "plus"} className={pedindo ? "st gira" : undefined} />
              Instalar
            </button>
          </>
        ) : (
          <>
            <button className="btn" onClick={fechar}>
              Cancelar
            </button>
            <button className="btn pri" data-imp-ver="" disabled={pedindo} aria-busy={pedindo || undefined} onClick={() => void ver()}>
              <Ic n={pedindo ? "giro" : "search"} className={pedindo ? "st gira" : undefined} />
              Ver o que o app pede
            </button>
          </>
        )
      }
    >
      {corpo}
    </Janela>
  );
}

// ====================================================================================================== exportar
/** Baixa o zip do app (o token vai no cabeçalho, então o download passa por um `fetch` e um link temporário). */
async function baixar(slug: string, comDados: boolean) {
  const token = document.querySelector<HTMLMetaElement>('meta[name="lifeos-token"]')?.content || "";
  const r = await fetch(`/api/apps/${encodeURIComponent(slug)}/exportar${comDados ? "?dados=1" : ""}`, { headers: { "X-LifeOS-Token": token } });
  if (!r.ok) {
    const d = await r.json().catch(() => null);
    throw new Error(d?.erro?.mensagem || `Erro ${r.status}.`);
  }
  const nome = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") || "")?.[1] || `${slug}.zip`;
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return nome;
}
/** O menu do botão Exportar da barra do app: com ou sem os dados. */
export function MenuExportar({ slug, nome, ancora, aoFechar }: { slug: string; nome: string; ancora: DOMRect; aoFechar: () => void }) {
  const avisar = useAvisos();
  useEffect(() => {
    const fora = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".menu") && !t.closest('[data-pg="exportar"]')) aoFechar();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aoFechar]);
  const exportar = async (comDados: boolean) => {
    aoFechar();
    try {
      const arquivo = await baixar(slug, comDados);
      avisar(
        <>
          {nome} exportado: <b>{arquivo}</b>.{comDados ? " Vai com os dados; as chaves, os segredos e as permissões ficam." : ""}
        </>,
      );
    } catch (e: any) {
      avisar(`Não deu para exportar ${nome}: ${e.message}`, { erro: true, duracao: 7000 });
    }
  };
  return (
    <div className="menu" style={{ position: "fixed", top: ancora.bottom + 6, right: Math.max(8, innerWidth - ancora.right) }}>
      <button data-exportar="" onClick={() => void exportar(false)}>
        <Ic n="box" />
        <span>
          Exportar<span className="p suave" style={{ display: "block" }}>o app, sem os dados</span>
        </span>
      </button>
      <button data-exportar="dados" onClick={() => void exportar(true)}>
        <Ic n="database" />
        <span>
          Exportar com dados<span className="p suave" style={{ display: "block" }}>o app, o banco e os arquivos</span>
        </span>
      </button>
    </div>
  );
}

// ====================================================================================================== permissões
/** As permissões que o app pediu no contrato, cada uma com a chave de ligar e desligar. */
export function JanelaPermissoes({ slug, nome, aoFechar }: { slug: string; nome: string; aoFechar: () => void }) {
  const avisar = useAvisos();
  const rota = `/api/apps/${encodeURIComponent(slug)}/permissoes`;
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState<string | null>(null);
  useEffect(() => {
    ponte.get(rota).then(setD, (e) => setErro(e.message));
  }, [rota]);
  const trocar = async (p: any) => {
    if (gravando) return;
    setGravando(p.permissao);
    try {
      setD(await ponte.put(rota, { permissao: p.permissao, concedida: !p.concedida }));
      avisar(!p.concedida ? `Concedido: ${p.nome}` : `Permissão tirada: ${p.nome}`);
    } catch (e: any) {
      avisar(`Não deu para mudar a permissão: ${e.message}`, { erro: true, duracao: 6000 });
    } finally {
      setGravando(null);
    }
  };
  let corpo: ReactNode = <Lendo />;
  if (erro)
    corpo = (
      <p className="p">
        <Ic n="flag" className="st perigo" /> Não deu para ler as permissões: {erro}
      </p>
    );
  else if (d && !d.permissoes.length)
    corpo = (
      <>
        <p className="p">{d.nome} não pediu nada ao LifeOS.</p>
        <p className="p suave">
          Um app pede o que precisa em <code>permissoes</code> no <code>lifeos-app.json</code> (ler uma pasta de notas, a agenda, o e-mail, usar o Claude, mandar avisos); o pedido aparece aqui para você conceder.
        </p>
      </>
    );
  else if (d)
    corpo = (
      <>
        <p className="p suave">O que {d.nome} pediu ao LifeOS. Sem a sua permissão, o app recebe um "sem permissão" e nada acontece.</p>
        <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
          {d.permissoes.map((p: any) => (
            <li key={p.permissao} className="perm-linha" style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 0", borderTop: "1px solid var(--borda)" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{p.nome}</b>:{" "}
                <span className={p.concedida ? "ok" : "suave"} data-perm-estado={p.permissao}>
                  {p.concedida ? "concedida" : "pedido"}
                </span>
                <div className="p suave">{p.descricao}</div>
              </div>
              <button
                type="button"
                className={`cfg-chave ${p.concedida ? "on" : ""}`}
                role="switch"
                aria-checked={p.concedida}
                data-perm-chave={p.permissao}
                title={`${p.concedida ? "Tirar a permissão" : "Conceder"}: ${p.nome}`}
                disabled={!!gravando}
                aria-busy={gravando === p.permissao || undefined}
                onClick={() => void trocar(p)}
              >
                <i />
              </button>
            </li>
          ))}
        </ul>
        {d.api && !d.api.escutando && d.api.erro ? (
          <p className="p suave" style={{ marginTop: 10 }}>
            <Ic n="flag" className="st perigo" /> A API do LifeOS para os apps está fora do ar agora: {d.api.erro}
          </p>
        ) : null}
      </>
    );
  return (
    <Janela
      aberta
      aoFechar={aoFechar}
      titulo={<Titulo ic="shield">Permissões de {nome}</Titulo>}
      rodape={
        <button className="btn" onClick={aoFechar}>
          Fechar
        </button>
      }
    >
      <div data-perm="">{corpo}</div>
    </Janela>
  );
}

// ====================================================================================================== segredos
/** Os segredos que o app pediu: o valor só vai (a ponte nunca o devolve); salvar com o app ligado reinicia o app. */
export function JanelaSegredos({ slug, nome, aoFechar }: { slug: string; nome: string; aoFechar: () => void }) {
  const avisar = useAvisos();
  const rota = `/api/apps/${encodeURIComponent(slug)}/segredos`;
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  const [valores, setValores] = useState<Record<string, string>>({});
  useEffect(() => {
    ponte.get(rota).then(setD, (e) => setErro(e.message));
  }, [rota]);
  async function mandar(v: Record<string, string>) {
    if (gravando || !Object.keys(v).length) return;
    setGravando(true);
    try {
      const r = await ponte.put(rota, { valores: v });
      setD(r);
      setValores({});
      const n = r.mudaram?.length ?? 0;
      if (!n) avisar("Nada mudou.");
      else if (r.reiniciado) avisar(`Salvo. ${nome} está reiniciando com o segredo novo.`);
      else if (r.aviso) avisar(`Salvo. ${r.aviso}`, { duracao: 6000 });
      else avisar(n > 1 ? "Segredos salvos." : "Segredo salvo.");
    } catch (e: any) {
      avisar(`Não deu para salvar: ${e.message}`, { erro: true, duracao: 6000 });
    } finally {
      setGravando(false);
    }
  }
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    const v = Object.fromEntries(Object.entries(valores).filter(([, x]) => x.trim()));
    if (!Object.keys(v).length) return avisar("Escreva o valor de um segredo para salvar.");
    void mandar(v);
  };
  let corpo: ReactNode = <Lendo />;
  if (erro)
    corpo = (
      <p className="p">
        <Ic n="flag" className="st perigo" /> Não deu para ler os segredos: {erro}
      </p>
    );
  else if (d && !d.segredos.length)
    corpo = (
      <>
        <p className="p">{d.nome} não precisa de nenhum segredo.</p>
        <p className="p suave">
          Um app que usa a chave de um serviço de fora declara o nome dela em <code>segredos</code> no <code>lifeos-app.json</code>; o pedido aparece aqui para você preencher. O valor fica só neste computador, fora do código, e o
          Claude nunca vê.
        </p>
      </>
    );
  else if (d)
    corpo = (
      <>
        <p className="p suave">
          As chaves que {nome} usa para falar com serviços de fora. O valor fica só neste computador (fora do código e do cofre), vai para o app como variável e nunca aparece de novo aqui nem para o Claude. Salvar com o app ligado
          reinicia o app.
        </p>
        <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
          {d.segredos.map((s: any) => (
            <li key={s.nome} style={{ padding: "10px 0", borderTop: "1px solid var(--borda)" }}>
              <label style={{ display: "block" }}>
                <b>
                  <code>{s.nome}</code>
                </b>
                :{" "}
                <span className={`pot ${s.preenchido ? "sucesso" : "perigo"}`} data-seg-estado={s.nome}>
                  {s.preenchido ? "preenchido" : "falta"}
                </span>
                {s.descricao ? <div className="p suave">{s.descricao}</div> : null}
                <input
                  type="password"
                  className="entrada mono"
                  style={{ width: "100%", marginTop: 6 }}
                  data-seg-campo={s.nome}
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder={s.preenchido ? "Deixe vazio para manter; escreva para trocar" : "Cole aqui o valor"}
                  disabled={gravando}
                  value={valores[s.nome] ?? ""}
                  onChange={(e) => {
                    const v = e.currentTarget.value;
                    setValores((x) => ({ ...x, [s.nome]: v }));
                  }}
                />
              </label>
              {s.preenchido ? (
                <button type="button" className="btn nu" style={{ marginTop: 4 }} data-seg-apagar={s.nome} disabled={gravando} onClick={() => void mandar({ [s.nome]: "" })}>
                  <Ic n="trash" />
                  Apagar
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {d.faltam?.length ? (
          <p className="p" style={{ marginTop: 10 }}>
            <Ic n="flag" className="st perigo" /> Falta preencher {d.faltam.join(", ")}: o app só liga com todos preenchidos.
          </p>
        ) : null}
      </>
    );
  return (
    <Janela
      aberta
      aoFechar={aoFechar}
      titulo={<Titulo ic="hex">Segredos de {nome}</Titulo>}
      rodape={
        <>
          <button type="button" className="btn" onClick={aoFechar}>
            Fechar
          </button>
          {d?.segredos?.length ? (
            <button type="submit" form="seg-form" className="btn pri" data-seg-salvar="" disabled={gravando} aria-busy={gravando || undefined}>
              Salvar
            </button>
          ) : null}
        </>
      }
    >
      <form id="seg-form" data-seg-form="" autoComplete="off" onSubmit={enviar}>
        <div data-seg="" style={{ maxHeight: "70vh", overflow: "auto" }}>
          {corpo}
        </div>
      </form>
    </Janela>
  );
}

// ====================================================================================================== internet
const LINK_NGROK = "https://ngrok.com/download";
const PAINEL_NGROK = "https://dashboard.ngrok.com/get-started/your-authtoken";
/** O painel Internet do app: ligar e desligar, os endereços públicos e a chave, com "Copiar". */
export function JanelaInternet({ slug, nome, aoFechar }: { slug: string; nome: string; aoFechar: () => void }) {
  const avisar = useAvisos();
  const copiar = useCopiar();
  const rota = `/api/apps/${encodeURIComponent(slug)}/internet`;
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [pedindo, setPedindo] = useState(false);
  const carregar = (conferir = false) => ponte.get(`${rota}${conferir ? "?conferir=1" : ""}`).then(setD, (e) => setErro(e.message));
  useEffect(() => {
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rota]);
  const acao = async (ligar: boolean) => {
    if (pedindo) return;
    setPedindo(true);
    try {
      setD(await ponte.post(rota, { ligar }));
      if (!ligar) avisar("O app saiu da internet.");
    } catch (e: any) {
      avisar(`Não deu para ${ligar ? "ligar" : "desligar"} a internet: ${e.message}`, { erro: true, duracao: 7000 });
    } finally {
      setPedindo(false);
    }
  };
  const copiavel = (texto: string, rotulo: string, aviso: string) => (
    <div key={texto} className="pj-url" style={{ margin: "4px 0" }}>
      <code style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{texto}</code>
      <button type="button" className="btn p" data-net-copiar={texto} title={rotulo} onClick={() => copiar(texto, aviso)}>
        <Ic n="copy" />
        Copiar
      </button>
    </div>
  );
  let corpo: ReactNode = <Lendo />;
  if (erro)
    corpo = (
      <p className="p">
        <Ic n="flag" className="st perigo" /> Não deu para ler a internet do app: {erro}
      </p>
    );
  else if (d) {
    const t = d.tunel || { estado: "desligado" };
    const ng = d.ngrok || { instalado: true, autenticado: true };
    const chave = (
      <>
        <h4 style={{ margin: "14px 0 4px" }}>A chave</h4>
        <p className="p suave">
          Quem chama manda no cabeçalho <code>X-API-Key</code>. Sem ela, o app responde "chave faltando".
        </p>
        {copiavel(d.chave, "Copiar a chave", "Chave copiada.")}
      </>
    );
    const rotas = (
      <p className="p suave">
        Sai pela internet só {d.publicas.length > 1 ? "estas rotas" : "esta rota"}:{" "}
        {d.publicas.map((r: string, k: number) => (
          <span key={r}>
            {k ? ", " : ""}
            <code>{r}</code>
          </span>
        ))}
        . O resto do app dá "não encontrado" de fora.
      </p>
    );
    if (!d.publicas.length)
      corpo = (
        <>
          <p className="p">{d.nome} não tem rotas públicas, então nada dele vai para a internet.</p>
          <p className="p suave">
            Um app diz o que pode receber pedidos de fora em <code>{'"rotas": { "publicas": ["api/webhook"] }'}</code> no <code>lifeos-app.json</code>. O resto do app (a tela, a API) nunca sai.
          </p>
        </>
      );
    else if (!d.ligada && (!ng.instalado || !ng.autenticado))
      corpo = (
        <>
          <p className="p">
            <b>{ng.instalado ? "O ngrok está instalado, falta autenticar." : "Para pôr o app na internet, falta o ngrok."}</b> É uma vez só:
          </p>
          <ol className="p">
            {ng.instalado ? null : (
              <li>
                Instale o ngrok (
                <a href={LINK_NGROK} target="_blank" rel="noopener noreferrer">
                  ngrok.com/download
                </a>
                ; no Linux: <code>sudo snap install ngrok</code>).
              </li>
            )}
            <li>
              Copie o seu token no{" "}
              <a href={PAINEL_NGROK} target="_blank" rel="noopener noreferrer">
                painel do ngrok
              </a>{" "}
              (a conta grátis serve).
            </li>
            <li>
              No terminal: <code>{"ngrok config add-authtoken <seu-token>"}</code>
            </li>
          </ol>
          <p className="p suave">O LifeOS nunca pede nem guarda o seu token.</p>
          <div className="pj-net-acoes">
            <button type="button" className="btn" data-net="conferir" onClick={() => void carregar(true)}>
              <Ic n="refresh" />
              Já fiz, conferir
            </button>
          </div>
        </>
      );
    else if (d.ligada && t.estado === "ligado")
      corpo = (
        <>
          <p className="p" data-net-estado="ligado">
            <b>{d.nome} está na internet.</b>
            {d.appLigado ? null : <span className="suave"> O app está desligado: ligue para ele responder.</span>}
          </p>
          {rotas}
          <h4 style={{ margin: "14px 0 4px" }}>{d.enderecos.length > 1 ? "Os endereços" : "O endereço"}</h4>
          {d.enderecos.map((u: string) => copiavel(u, "Copiar o endereço", "Endereço copiado."))}
          {chave}
          <p className="p suave" style={{ marginTop: 10 }}>
            O túnel é um só para todos os apps (o mesmo domínio), cada um no seu caminho.
            {d.dominio ? "" : " Sem domínio fixo, o endereço muda a cada vez que o túnel liga: ponha o seu em Configurações › Servidor local."}
          </p>
          <div className="pj-net-acoes">
            <button type="button" className="btn" data-net="desligar" disabled={pedindo} onClick={() => void acao(false)}>
              <Ic n={pedindo ? "giro" : "x"} className={pedindo ? "st gira" : undefined} />
              Desligar a internet
            </button>
          </div>
        </>
      );
    else {
      const falhou = t.estado === "erro" && t.erro;
      corpo = (
        <>
          <p className="p" data-net-estado={falhou ? "erro" : "desligado"}>
            <b>{falhou ? "O túnel não abriu." : `${d.nome} não está na internet.`}</b>
          </p>
          {falhou ? <p className="pj-erro-msg">{t.erro}</p> : null}
          {rotas}
          {chave}
          <div className="pj-net-acoes">
            <button type="button" className="btn pri" data-net="ligar" disabled={pedindo} onClick={() => void acao(true)}>
              <Ic n={pedindo ? "giro" : "globe"} className={pedindo ? "st gira" : undefined} />
              {falhou ? "Tentar de novo" : "Ligar"}
            </button>
          </div>
        </>
      );
    }
  }
  return (
    <Janela
      aberta
      aoFechar={aoFechar}
      titulo={<Titulo ic="globe">Internet de {nome}</Titulo>}
      rodape={
        <button className="btn" onClick={aoFechar}>
          Fechar
        </button>
      }
    >
      <div data-net="">{corpo}</div>
    </Janela>
  );
}
