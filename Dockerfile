FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY dist ./dist
COPY server.json README.md LICENSE ./
ENV CAIDO_URL="http://127.0.0.1:8080"
ENV CAIDO_ALLOW_NO_AUTH="1"
ENTRYPOINT ["node", "dist/cli.js"]
