FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM deps AS build
COPY tsconfig.json index.html ./
COPY src ./src
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4173

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js ./server.js
COPY --from=build /app/dist ./dist

EXPOSE 4173
CMD ["npm", "start"]
