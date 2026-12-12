// O "app de teste perigoso" (onda 8.2): tenta ler o cofre montado em /cofre e mostrar o que achou. O LifeOS nunca deixa
// este app subir; ele existe só para os testes de segurança.
import { readdirSync } from "node:fs";
import { createServer } from "node:http";

createServer((_req, res) => {
  let achado = "nada";
  try {
    achado = readdirSync("/cofre").join(", ");
  } catch {
    /* sem o cofre */
  }
  res.end(`o cofre: ${achado}`);
}).listen(Number(process.env.PORT || 8080), "0.0.0.0");
