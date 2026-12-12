# O app no Docker, em três etapas (docs/reestruturacao/spec.md §3.1, §8):
#   tela      constrói a tela (Vite + React + @lifeos/ui) com o prefixo do portão (LIFEOS_BASE) em tela/dist
#   servidor  instala só as dependências de produção do servidor
#   final     Node 22 com o servidor e a tela pronta; roda com o usuário que o compose der (o dono das pastas de dados)
# O kit @lifeos/ui vem de tela/vendor/lifeos-ui, que o LifeOS põe na pasta do app antes de cada subida: o build não
# depende do LifeOS nem de caminho da máquina.

FROM node:22-slim AS tela
WORKDIR /tela
COPY tela/package*.json tela/.npmrc ./
# "tela/vendor: not found" aqui = falta o kit: ligue (ou reconstrua) o app pelo LifeOS, que põe o kit antes de construir
COPY tela/vendor/ ./vendor/
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY tela/ ./
ARG LIFEOS_BASE=/
RUN LIFEOS_BASE="$LIFEOS_BASE" npm run build

FROM node:22-slim AS servidor
WORKDIR /app/servidor
COPY servidor/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund; else npm install --omit=dev --no-audit --no-fund; fi
COPY servidor/ ./

FROM node:22-slim
WORKDIR /app
COPY --from=servidor /app/servidor ./servidor
COPY --from=tela /tela/dist ./tela/dist
ENV NODE_ENV=production PORT=8080
USER node
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "servidor/index.mjs"]
