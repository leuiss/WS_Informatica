#!/usr/bin/env bash
set -euo pipefail
umask 077

destino="${1:-/var/backups/workshop}"
dias="${RESPALDOS_DIAS:-14}"
fecha="$(date +%Y-%m-%d_%H%M)"

mkdir -p "$destino"
destino="$(cd "$destino" && pwd)"
cd "$(dirname "$0")/.."

docker compose exec -T workshop-db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "$destino/bd-$fecha.dump.parcial"
mv "$destino/bd-$fecha.dump.parcial" "$destino/bd-$fecha.dump"

docker compose exec -T workshop-backend tar czf - -C /app/almacenamiento . \
  > "$destino/archivos-$fecha.tgz.parcial"
mv "$destino/archivos-$fecha.tgz.parcial" "$destino/archivos-$fecha.tgz"

find "$destino" -maxdepth 1 -type f \
  \( -name 'bd-*.dump' -o -name 'archivos-*.tgz' -o -name '*.parcial' \) \
  -mtime +"$dias" -delete

echo "Respaldo guardado en $destino: bd-$fecha.dump y archivos-$fecha.tgz"
