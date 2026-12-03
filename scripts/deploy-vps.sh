#!/usr/bin/env bash
set -euo pipefail

# On-VPS production deploy script for Milk Mania (Organic HILLS™)
# Usage:
#   ./scripts/deploy-vps.sh                        # rebuild all app services + nginx
#   ./scripts/deploy-vps.sh admin-web finance-web  # rebuild selected services + nginx
#   ./scripts/deploy-vps.sh --no-cache api         # clean rebuild without Docker cache

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

if [ ! -f .env ]; then
  echo "ERROR: .env file missing in $PROJECT_DIR" >&2
  exit 1
fi

NO_CACHE=""
SERVICES=()
for arg in "$@"; do
  if [ "$arg" = "--no-cache" ]; then
    NO_CACHE="--no-cache"
  else
    SERVICES+=("$arg")
  fi
done

if [ "${#SERVICES[@]}" -eq 0 ]; then
  SERVICES=(api admin-web finance-web vendor-web customer-web delivery-web)
fi

if [ -d .git ]; then
  echo "[1/3] Pulling latest origin/main..."
  git pull origin main
fi

echo "[2/3] Building services: ${SERVICES[*]} ${NO_CACHE}"
docker compose -f infra/docker-compose.prod.yml --env-file .env build $NO_CACHE "${SERVICES[@]}"

echo "[3/3] Restarting services + nginx..."
docker compose -f infra/docker-compose.prod.yml --env-file .env up -d --force-recreate "${SERVICES[@]}" nginx

docker compose -f infra/docker-compose.prod.yml --env-file .env ps
echo "Deploy complete."
