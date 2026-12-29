#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 2 ] || [ ! -f "$1" ] || [ ! -f "$2" ]; then
  echo "Uso: bash despliegue/restaurar.sh <respaldo de la base de datos .dump> <respaldo de los archivos .tgz>" >&2
  exit 1
fi

bd="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
archivos="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
cd "$(dirname "$0")/.."

echo "Esto REEMPLAZA la base de datos y los archivos subidos de este servidor por los del respaldo."
read -r -p "Escribe «restaurar» para seguir: " respuesta
if [ "$respuesta" != "restaurar" ]; then
  echo "Cancelado: no se ha cambiado nada."
  exit 1
fi

docker compose stop workshop-backend
docker compose up -d --wait workshop-db

docker compose exec -T workshop-db sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --single-transaction' \
  < "$bd"

# `nodo`, y no el `node` de la imagen base: es el usuario sin privilegios con el
# que corre la API (backend/Dockerfile), y son distintos (uid 100 y 1000). Con
# otro dueño, subir o borrar archivos respondería 500. La imagen de desarrollo
# corre como root y no tiene `nodo`: ahí no hace falta cambiarlo.
docker compose run --rm -T --no-deps --user root --entrypoint sh workshop-backend -c \
  'find /app/almacenamiento -mindepth 1 -delete && tar xzf - -C /app/almacenamiento &&
   if id nodo >/dev/null 2>&1; then chown -R nodo:nodo /app/almacenamiento; fi' \
  < "$archivos"

docker compose up -d --wait

# Una consulta a la base de datos restaurada; la recibe el `sh` del contenedor
# como argumento, así que no hace falta escapar sus comillas.
consultar() {
  docker compose exec -T workshop-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"' sh "$1"
}

# Los archivos de los equipos de la organización previa tienen su propia tabla.
# Un respaldo anterior a ella no la trae: entonces cuenta 0.
echo "Archivos registrados en la base de datos: $(consultar 'SELECT count(*) FROM archivos') documentos y fotos," \
  "y $(consultar 'SELECT count(*) FROM archivos_equipo' 2>/dev/null || echo 0) de los equipos"
echo "Ficheros en el disco (documentos, fotos, miniaturas, medios y archivos de los equipos): $(docker compose exec -T workshop-backend sh -c \
  'find /app/almacenamiento -type f | wc -l')"

# Como el usuario con el que corre la API: si no puede escribir, subir o borrar
# archivos respondería 500 aunque la plataforma se vea bien.
if ! docker compose exec -T workshop-backend sh -c \
  'for d in /app/almacenamiento /app/almacenamiento/*/; do
     [ -d "$d" ] || continue
     touch "$d/.prueba-escritura" && rm "$d/.prueba-escritura" || exit 1
   done'; then
  echo "ERROR: la API no puede escribir en /app/almacenamiento: subir o borrar archivos respondería 500." >&2
  echo "Corrígelo con: docker compose exec -u root workshop-backend chown -R nodo:nodo /app/almacenamiento" >&2
  exit 1
fi
echo "La API puede escribir en los archivos subidos."
