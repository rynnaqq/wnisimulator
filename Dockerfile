FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts .env.socket ./
COPY apps ./apps
COPY packages ./packages
RUN npm run build:local

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3001 HOST=0.0.0.0 ROOM_STORE_FILE=/data/rooms.json
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
VOLUME ["/data"]
EXPOSE 3001
CMD ["node", "dist/server/index.js"]
