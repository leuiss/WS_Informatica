# ============================================================
#  Backend NestJS · Workshop de Informática UACh
#  Multi-etapa: "desarrollo" (hot reload) y "produccion"
#  Gestor de paquetes: pnpm, activado con corepack
# ============================================================
FROM node:22-alpine AS base
WORKDIR /app
RUN apk add --no-cache dumb-init
# Hora de Chile, como la base de datos: las fechas de workshops y talleres son
# `timestamp` sin zona, y el driver de Postgres las lee y escribe en la hora
# local del proceso. En UTC, cada evento se correría tres o cuatro horas.
ENV TZ=America/Santiago
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
# La versión concreta la fija el campo "packageManager" del package.json
RUN corepack enable

# ---------- dependencias ----------
FROM base AS dependencias
# pnpm-workspace.yaml trae los ajustes (allowBuilds), así que va en esta capa
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-backend,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---------- desarrollo (usada por docker compose) ----------
FROM base AS desarrollo
ENV NODE_ENV=development
COPY --from=dependencias /app/node_modules ./node_modules
COPY . .
RUN corepack install
RUN mkdir -p /app/almacenamiento
EXPOSE 3000
CMD ["dumb-init", "pnpm", "run", "start:dev"]

# ---------- compilación ----------
FROM base AS compilacion
COPY --from=dependencias /app/node_modules ./node_modules
COPY . .
RUN pnpm run build && pnpm prune --prod

# ---------- producción ----------
FROM base AS produccion
ENV NODE_ENV=production
RUN addgroup -S nodo && adduser -S nodo -G nodo \
    && mkdir -p /app/almacenamiento && chown nodo:nodo /app/almacenamiento
COPY --from=compilacion /app/node_modules ./node_modules
COPY --from=compilacion /app/dist ./dist
COPY --from=compilacion /app/package.json ./
USER nodo
EXPOSE 3000
CMD ["dumb-init", "node", "dist/main.js"]
