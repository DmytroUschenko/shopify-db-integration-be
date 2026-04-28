# ---- Builder stage ----
FROM node:20-alpine AS builder

WORKDIR /app

# Install build tools for native modules (e.g., bcrypt)
RUN apk add --no-cache python3 make g++

# Install all dependencies (including devDeps for TS compile)
COPY package*.json ./
RUN npm ci

# Copy source and config
COPY tsconfig*.json nest-cli.json ./
COPY src/ ./src/

# Compile TypeScript
RUN npm run build

# ---- Production stage ----
FROM node:20-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# Install only production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy compiled output
COPY --from=builder /app/dist ./dist

# Use non-root user
USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:3001/health || exit 1

CMD ["node", "dist/main"]
