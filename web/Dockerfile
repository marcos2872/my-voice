FROM node:22-alpine

WORKDIR /app

# deps ficam na imagem; o compose monta ./web por cima e preserva este diretório num volume
COPY package.json package-lock.json* ./
RUN npm ci || npm install

COPY . .

EXPOSE 5173

# --host 0.0.0.0 para o HMR atravessar o container
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
