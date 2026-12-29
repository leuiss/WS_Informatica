# ============================================================
#  Frontend Angular · Workshop de Informática UACh
#  "desarrollo" sirve con ng serve; "produccion" con Nginx
#  Gestor de paquetes: pnpm, activado con corepack
# ============================================================
FROM node:22-alpine AS base
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
# La versión concreta la fija el campo "packageManager" del package.json
RUN corepack enable

# ---------- dependencias ----------
FROM base AS dependencias
# pnpm-workspace.yaml trae los ajustes (allowBuilds), así que va en esta capa
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-frontend,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---------- desarrollo (usada por docker compose) ----------
FROM base AS desarrollo
ENV NODE_ENV=development
COPY --from=dependencias /app/node_modules ./node_modules
COPY . .
RUN corepack install
EXPOSE 4200
CMD ["pnpm", "start"]

# ---------- compilación ----------
FROM base AS compilacion
ARG AUTH0_DOMINIO
ARG AUTH0_CLIENTE_ID
ARG AUTH0_AUDIENCIA
ARG CAPTCHA_CLAVE_SITIO
COPY --from=dependencias /app/node_modules ./node_modules
COPY . .
RUN test -n "$AUTH0_DOMINIO" && test -n "$AUTH0_CLIENTE_ID" && test -n "$AUTH0_AUDIENCIA" && test -n "$CAPTCHA_CLAVE_SITIO" \
    || { echo "Faltan AUTH0_DOMINIO, AUTH0_CLIENTE_ID, AUTH0_AUDIENCIA o CAPTCHA_CLAVE_SITIO para compilar el frontend de producción" >&2; exit 1; }
RUN pnpm exec ng build \
    --define "AUTH0_DOMINIO='$AUTH0_DOMINIO'" \
    --define "AUTH0_CLIENTE_ID='$AUTH0_CLIENTE_ID'" \
    --define "AUTH0_AUDIENCIA='$AUTH0_AUDIENCIA'" \
    --define "CAPTCHA_CLAVE_SITIO='$CAPTCHA_CLAVE_SITIO'"

# ---------- producción ----------
FROM nginx:1.30-alpine AS produccion
ARG AUTH0_DOMINIO
COPY --from=compilacion /app/dist/frontend/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN sed -i "s|__AUTH0_DOMINIO__|$AUTH0_DOMINIO|g" /etc/nginx/conf.d/default.conf \
    && ! grep -q __AUTH0_DOMINIO__ /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
