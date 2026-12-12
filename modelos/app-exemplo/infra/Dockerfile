# O app de exemplo: Node 22, sem dependências.
FROM node:22-slim
WORKDIR /app
COPY servidor/ ./servidor/
ENV NODE_ENV=production PORT=8080
USER node
EXPOSE 8080
CMD ["node", "servidor/index.mjs"]
