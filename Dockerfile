# Build stage: install all dependencies, compile, then drop dev dependencies.
FROM node:26-slim AS build
WORKDIR /app

COPY package.json pnpm-lock.yaml ./
# Node 25 and later don't bundle corepack, so install the pnpm version
# pinned in package.json directly.
RUN npm install -g "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")"
RUN pnpm install --frozen-lockfile

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN pnpm build && pnpm prune --prod

# Runtime stage: compiled output and production dependencies only.
FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

USER node
CMD ["node", "dist/index.js"]
