# A API importa web/src/engine-body.ts e web/src/delivery.ts, então a imagem
# espelha o layout do repo (contexto = raiz) em vez de copiar só ./server.
FROM node:24-alpine

WORKDIR /app
COPY server/package.json server/package-lock.json* ./server/
COPY server ./server
COPY web/src/engine-body.ts web/src/delivery.ts ./web/src/

WORKDIR /app/server
RUN (npm ci --omit=dev || npm install --omit=dev) && npm cache clean --force

ENV PORT=8787 DATA_DIR=/data NODE_ENV=production
EXPOSE 8787
CMD ["node", "src/main.ts"]
