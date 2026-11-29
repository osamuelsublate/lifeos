/**
 * O slug de um artefato a partir do título, o mesmo que o gerador do cofre de demonstração usa para a pasta
 * `artefatos/<slug>/` (`semente/converter.ts` importa daqui). Quem fala de um artefato do protótipo pelo título
 * (as entregas do motor simulado) acha a pasta certa sem nome fixo no código.
 */
export const slugDeTexto = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "nota";

/** `artefatos/<slug>/`: até 60 caracteres (o gerador põe `-2`, `-3` só quando dois títulos dão o mesmo slug). */
export const slugDoArtefato = (titulo: string) => slugDeTexto(titulo).slice(0, 60);

/** A rota da Memória para a nota companheira de um artefato. */
export const rotaDoArtefato = (titulo: string) => `memoria/artefatos/${slugDoArtefato(titulo)}/artefato.md`;
