/** Corpo de erro padrão da API: a mensagem já vem em português, pronta para o toast. */
export interface CorpoDeErro {
  erro: { codigo: string; mensagem: string };
}

export const erro = (codigo: string, mensagem: string): CorpoDeErro => ({ erro: { codigo, mensagem } });

/** Lance de dentro de uma rota; o servidor converte no corpo padrão com o status certo. */
export class ErroDaPonte extends Error {
  constructor(
    public readonly status: number,
    public readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export const naoAchou = (mensagem = "Não encontrado.") => new ErroDaPonte(404, "nao_encontrado", mensagem);
export const invalido = (mensagem: string) => new ErroDaPonte(400, "invalido", mensagem);
export const conflito = (mensagem: string) => new ErroDaPonte(409, "conflito", mensagem);
export const proibido = (mensagem: string) => new ErroDaPonte(403, "proibido", mensagem);
