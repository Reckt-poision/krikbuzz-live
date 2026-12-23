FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY scripts ./scripts
COPY migrations ./migrations
USER node
EXPOSE 5000
CMD ["sh", "-c", "node scripts/migrate.mjs && node scripts/seed-demo.mjs && exec node src/server.mjs"]
