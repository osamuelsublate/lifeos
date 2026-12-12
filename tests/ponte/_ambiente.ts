/**
 * Roda antes de cada arquivo de teste: nenhum teste fala com o Docker da máquina sem querer. Os apps plugin
 * (`ponte/src/apps/docker.ts`) usam `LIFEOS_DOCKER` (ou o `docker` do PATH); aqui ele aponta para um binário que não
 * existe, e o teste que precisa de um Docker põe o seu falso (`apps-plugin-api.test.ts`).
 */
if (!process.env.LIFEOS_DOCKER) process.env.LIFEOS_DOCKER = "/nao-existe/docker-dos-testes-do-lifeos";
