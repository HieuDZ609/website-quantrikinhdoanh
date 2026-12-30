FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm install
COPY server server
COPY web web
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm install --omit=dev
COPY --from=builder /app/server/dist server/dist
COPY --from=builder /app/server/src/schema.sql server/dist/schema.sql
COPY --from=builder /app/web/dist web/dist
EXPOSE 3001
CMD ["node", "server/dist/index.js"]
