// @vitest-environment jsdom
/**
 * Os componentes React do kit (`ui/src/componentes/`): cada um monta as classes do LifeOS (as do ds.css) e se comporta
 * como o guia diz (a janela fecha no Esc, as abas trocam, o erro tem "Tentar de novo", o tema segue o LifeOS).
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Abas, AreaDeTexto, Aviso, Botao, CabecalhoDePagina, Caixa, Campo, Carregando, Cartao, Contador, Erro, Faixa, Formulario,
  ItemDaLista, Janela, Lista, ListaEDetalhe, Painel, ProvedorDeAvisos, Selo, Seletor, Tabela, Vazio, temaDaMensagem, useAvisos,
  useTemaDoLifeOS,
} from "../../ui/src/index.ts";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Botao", () => {
  it("as variantes e os tamanhos viram as classes do ds.css", () => {
    render(
      <>
        <Botao>Padrão</Botao>
        <Botao variante="principal">Principal</Botao>
        <Botao variante="ok">Ok</Botao>
        <Botao variante="perigo">Perigo</Botao>
        <Botao variante="nu">Nu</Botao>
        <Botao tamanho="pequeno">Pequeno</Botao>
        <Botao tamanho="grande">Grande</Botao>
      </>,
    );
    const classe = (t: string) => screen.getByRole("button", { name: t }).className;
    expect(classe("Padrão")).toBe("btn");
    expect(classe("Principal")).toBe("btn pri");
    expect(classe("Ok")).toBe("btn ok");
    expect(classe("Perigo")).toBe("btn perigo");
    expect(classe("Nu")).toBe("btn nu");
    expect(classe("Pequeno")).toBe("btn p");
    expect(classe("Grande")).toBe("btn g");
    expect(screen.getByRole("button", { name: "Padrão" }).getAttribute("type")).toBe("button");
  });
  it("clica e respeita o desligado", () => {
    const f = vi.fn();
    render(<><Botao onClick={f}>Salvar</Botao><Botao onClick={f} disabled>Nada</Botao></>);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    fireEvent.click(screen.getByRole("button", { name: "Nada" }));
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("campos", () => {
  it("Campo liga o rótulo, a dica e o erro ao input", () => {
    render(<><Campo rotulo="Nome" dica="Aparece na lista." /><Campo rotulo="Valor" erro="Escreva um número." /></>);
    const nome = screen.getByLabelText("Nome");
    expect(nome.className).toBe("entrada");
    expect(document.getElementById(nome.getAttribute("aria-describedby")!)?.textContent).toBe("Aparece na lista.");
    const valor = screen.getByLabelText("Valor");
    expect(valor.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe("Escreva um número.");
    expect(valor.closest(".grupo-campo")?.classList.contains("com-erro")).toBe(true);
  });
  it("Campo com ícone vira a busca (.campo)", () => {
    render(<Campo icone={<svg />} aria-label="Buscar" />);
    expect(screen.getByLabelText("Buscar").parentElement?.className).toBe("campo");
  });
  it("AreaDeTexto, Seletor e Caixa", () => {
    const mudou = vi.fn();
    render(
      <>
        <AreaDeTexto rotulo="Descrição" />
        <Seletor rotulo="Prioridade" opcoes={["Alta", { valor: "b", rotulo: "Baixa" }]} defaultValue="b" />
        <Caixa rotulo="Feita" onChange={mudou} />
      </>,
    );
    expect(screen.getByLabelText("Descrição").tagName).toBe("TEXTAREA");
    const sel = screen.getByLabelText("Prioridade") as HTMLSelectElement;
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Alta", "Baixa"]);
    expect(sel.value).toBe("b");
    const caixa = screen.getByRole("checkbox", { name: "Feita" });
    expect(caixa.closest("label")?.className).toBe("marcar");
    fireEvent.click(caixa);
    expect(mudou).toHaveBeenCalled();
  });
});

describe("conteúdo", () => {
  it("Cartao e Painel", () => {
    const { container } = render(<Painel><Cartao titulo="Finanças" meta="hoje">R$ 10</Cartao></Painel>);
    expect(container.querySelector(".cartoes > .cartao .tit")?.textContent).toBe("Finanças");
    expect(container.querySelector(".cartao p")?.textContent).toBe("R$ 10");
    expect(container.querySelector(".cartao .meta")?.textContent).toBe("hoje");
  });
  it("Lista e ItemDaLista (selecionado, clicável)", () => {
    const f = vi.fn();
    const { container } = render(
      <Lista titulo="Tarefas" acoes={<Contador valor={2} />}>
        <ItemDaLista titulo="Um" meta="hoje" ativo />
        <ItemDaLista titulo="Dois" aoClicar={f} compacto />
      </Lista>,
    );
    expect(container.querySelector(".caixa > .caixa-cab .tit")?.textContent).toBe("Tarefas");
    expect(container.querySelectorAll(".lista-itens > li").length).toBe(2);
    expect(container.querySelector(".item.on .tit")?.textContent).toBe("Um");
    fireEvent.click(screen.getByRole("button", { name: /Dois/ }));
    expect(f).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Dois/ }).className).toBe("item compacto");
  });
  it("Tabela: cabeçalho, células, número à direita e o vazio", () => {
    const colunas = [{ chave: "nome", titulo: "Nome" }, { chave: "v", titulo: "Valor", alinhar: "num" as const, celula: (l: { v: number }) => `R$ ${l.v}` }];
    const { container, rerender } = render(<Tabela colunas={colunas} linhas={[{ nome: "Café", v: 3 }]} />);
    expect([...container.querySelectorAll("th")].map((t) => t.textContent)).toEqual(["Nome", "Valor"]);
    expect([...container.querySelectorAll("td")].map((t) => t.textContent)).toEqual(["Café", "R$ 3"]);
    expect(container.querySelectorAll("td")[1]?.className).toBe("num");
    rerender(<Tabela colunas={colunas} linhas={[]} vazio="Sem itens." />);
    expect(container.querySelector("td.vazia")?.textContent).toBe("Sem itens.");
  });
  it("Abas: troca no clique e nas setas, com o traço da marca (.on)", () => {
    render(<Abas abas={[{ id: "a", rotulo: "Abertas", contador: 2 }, { id: "f", rotulo: "Feitas" }]}>{(id) => <p>painel {id}</p>}</Abas>);
    expect(screen.getByRole("tablist").className).toBe("abas internas");
    expect(screen.getByRole("tab", { selected: true }).textContent).toBe("Abertas2");
    fireEvent.click(screen.getByRole("tab", { name: "Feitas" }));
    expect(screen.getByRole("tab", { selected: true }).className).toBe("on");
    expect(screen.getByRole("tabpanel").textContent).toBe("painel f");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Feitas" }), { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel").textContent).toBe("painel a");
  });
  it("Selo, Contador, Faixa e CabecalhoDePagina", () => {
    const { container } = render(
      <>
        <Selo cor="sucesso">pronto</Selo>
        <Selo>neutro</Selo>
        <Contador valor={7} marca />
        <Faixa cor="atencao" acoes={<Botao>Ligar</Botao>}>Desligado.</Faixa>
        <CabecalhoDePagina titulo="Tarefas" numero={3} acoes={<Botao variante="principal">Nova</Botao>} />
      </>,
    );
    expect(screen.getByText("pronto").className).toBe("rotulo sucesso");
    expect(screen.getByText("neutro").className).toBe("rotulo");
    expect(screen.getByText("7").className).toBe("contador marca");
    expect(container.querySelector(".aviso.atencao .acoes button")?.textContent).toBe("Ligar");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Tarefas 3");
    expect(container.querySelector(".titulo-pag .acoes .btn.pri")).not.toBeNull();
  });
});

describe("Janela", () => {
  function Exemplo({ aoFechar }: { aoFechar: () => void }) {
    const [aberta, setAberta] = useState(true);
    const fechar = () => { setAberta(false); aoFechar(); };
    return <Janela aberta={aberta} titulo="Apagar?" aoFechar={fechar} rodape={<Botao onClick={fechar}>Cancelar</Botao>}>Some da lista.</Janela>;
  }
  it("abre no body, com título, e fecha no Esc", () => {
    const f = vi.fn();
    render(<Exemplo aoFechar={f} />);
    const d = screen.getByRole("dialog", { name: "Apagar?" });
    expect(d.className).toBe("janela");
    expect(d.parentElement?.className).toBe("veu");
    expect(d.querySelector(".janela-pe button")?.textContent).toBe("Cancelar");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("fecha no × e clicando fora", () => {
    const f = vi.fn();
    const { unmount } = render(<Exemplo aoFechar={f} />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    unmount();
    render(<Exemplo aoFechar={f} />);
    fireEvent.mouseDown(document.querySelector(".veu")!);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("o Tab e o Shift+Tab giram dentro da janela (onda 8.1)", () => {
    render(
      <>
        <button type="button">Atrás da janela</button>
        <Janela aberta titulo="Novo item" aoFechar={() => {}} rodape={<><Botao>Cancelar</Botao><Botao variante="principal">Salvar</Botao></>}>
          <input aria-label="Nome" />
          <input aria-label="Escondido" hidden />
        </Janela>
      </>,
    );
    const fechar = screen.getByRole("button", { name: "Fechar" });
    const salvar = screen.getByRole("button", { name: "Salvar" });
    salvar.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(fechar);
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(salvar);
    // o foco na própria janela (ao abrir): o Shift+Tab vai para o último
    screen.getByRole("dialog").focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(salvar);
  });
});

describe("Aviso (toast)", () => {
  it("Aviso sozinho e o erro", () => {
    const { container } = render(<><Aviso>Tarefa criada.</Aviso><Aviso erro>Não deu.</Aviso></>);
    expect(container.querySelector(".toast")?.textContent).toBe("Tarefa criada.");
    expect(screen.getByRole("alert").className).toBe("toast erro");
  });
  it("useAvisos põe o aviso na fila e ele some sozinho", () => {
    vi.useFakeTimers();
    function Botoes() {
      const avisar = useAvisos();
      return <Botao onClick={() => avisar("Salvo.")}>Salvar</Botao>;
    }
    const { container } = render(<ProvedorDeAvisos><Botoes /></ProvedorDeAvisos>);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(container.querySelector(".toasts .toast")?.textContent).toBe("Salvo.");
    act(() => { vi.advanceTimersByTime(4000); });
    expect(container.querySelector(".toast.sai")).not.toBeNull();
    act(() => { vi.advanceTimersByTime(300); });
    expect(container.querySelector(".toast")).toBeNull();
  });
  it("useAvisos fora do provedor diz o que falta", () => {
    function Solto() { useAvisos(); return null; }
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Solto />)).toThrow(/ProvedorDeAvisos/);
  });
});

describe("estados", () => {
  it("Vazio, Carregando e Erro com Tentar de novo", () => {
    const tentar = vi.fn();
    const { container } = render(
      <>
        <Vazio acao={<Botao>Criar o primeiro item</Botao>}>Os itens aparecem aqui.</Vazio>
        <Carregando />
        <Erro aoTentarDeNovo={tentar}>O servidor não respondeu.</Erro>
      </>,
    );
    expect(container.querySelector(".vazio h3")?.textContent).toBe("Nada por aqui ainda");
    expect(screen.getByRole("status").textContent).toBe("Carregando…");
    expect(container.querySelector(".vazio.carregando .st.gira")).not.toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Não deu para carregar");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(tentar).toHaveBeenCalled();
  });
});

describe("padrões de tela", () => {
  it("ListaEDetalhe e Formulario (envia sem recarregar, Cancelar)", () => {
    const enviar = vi.fn();
    const cancelar = vi.fn();
    const { container } = render(
      <>
        <ListaEDetalhe lista={<p>lista</p>} detalhe={<p>detalhe</p>} />
        <Formulario titulo="Nova tarefa" rotuloDoEnviar="Criar tarefa" aoEnviar={enviar} aoCancelar={cancelar}>
          <Campo rotulo="Nome" />
        </Formulario>
      </>,
    );
    expect(container.querySelector(".lista-e-detalhe")?.children.length).toBe(2);
    expect(container.querySelector("form.caixa.formulario .caixa-cab")?.textContent).toBe("Nova tarefa");
    fireEvent.click(screen.getByRole("button", { name: "Criar tarefa" }));
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0]![0].defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(cancelar).toHaveBeenCalled();
  });
});

describe("tema", () => {
  it("lê as duas formas da mensagem do LifeOS e recusa o resto", () => {
    expect(temaDaMensagem({ tipo: "tema", tema: "claro" })).toBe("claro");
    expect(temaDaMensagem({ tema: "escuro" })).toBe("escuro");
    expect(temaDaMensagem({ tipo: "outro", tema: "claro" })).toBeNull();
    expect(temaDaMensagem({ tema: "roxo" })).toBeNull();
    expect(temaDaMensagem("claro")).toBeNull();
  });
  it("useTemaDoLifeOS põe o data-tema e troca com a mensagem do parent", () => {
    function T() { return <span>{useTemaDoLifeOS()}</span>; }
    document.documentElement.removeAttribute("data-tema");
    render(<T />);
    expect(document.documentElement.getAttribute("data-tema")).toBe("escuro");
    // no jsdom sem iframe, o parent é a própria janela
    act(() => { window.dispatchEvent(new MessageEvent("message", { data: { tipo: "tema", tema: "claro" }, source: window })); });
    expect(document.documentElement.getAttribute("data-tema")).toBe("claro");
    expect(screen.getByText("claro")).toBeTruthy();
  });
});
