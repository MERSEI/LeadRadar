FROM mcr.microsoft.com/playwright:v1.49.0-jammy AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm install

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY keywords.example.json ./

RUN mkdir -p /app/data

CMD ["node", "dist/index.js"]
