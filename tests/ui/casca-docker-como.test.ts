import { describe, expect, it } from "vitest";
// o comando à parte na faixa do Docker da casca (onda 8.1), com as mensagens da ponte (onda 8.2)
import { comandoDoComo } from "../../casca/src/paginas/apps/docker-como.ts";

describe("comandoDoComo", () => {
  it("tira o comando do 'como' do Docker sem permissão e do parado", () => {
    expect(comandoDoComo("Ponha seu usuário no grupo docker (sudo usermod -aG docker $USER), feche e abra o WSL de novo e recarregue esta tela.")).toBe("sudo usermod -aG docker $USER");
    expect(comandoDoComo("Abra o Docker Desktop (ou rode sudo service docker start no WSL), espere ele ficar pronto e recarregue esta tela.")).toBe("sudo service docker start");
  });
  it("sem comando no texto, nada", () => {
    expect(comandoDoComo("Instale o Docker Desktop com a integração do WSL ligada (ou o Docker Engine no WSL) e recarregue esta tela.")).toBeNull();
  });
});
