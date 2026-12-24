#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Milk Mania (Organic HILLS™) — Safe Production Deploy Script (Docker Compose)
# ==============================================================================
# Usage:
#   ./deploy.sh                        # Full pull + sequential build + deploy
#   ./deploy.sh --seed                 # First-time setup (also seeds starter accounts/catalog)
#   ./deploy.sh customer-web           # Rebuild & restart only customer-web + nginx
#   ./deploy.sh --no-cache api         # Clean rebuild of api + nginx
#   ./deploy.sh --skip-pull            # Deploy local checkout without git pull
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

COMPOSE_FILE="infra/docker-compose.prod.yml"
BACKUP_DIR="/var/backups/milkmania"
ALL_APP_SERVICES=(api admin-web finance-web vendor-web customer-web delivery-web)

BUILD_ARGS=()
SKIP_PULL="false"
RUN_SEED="false"
SERVICES=()

is_valid_service() {
  local target="$1"
  for allowed in "${ALL_APP_SERVICES[@]}"; do
    if [ "$allowed" = "$target" ]; then
      return 0
    fi
  done
  return 1
}

for arg in "$@"; do
  case "$arg" in
    --no-cache)  BUILD_ARGS+=(--no-cache) ;;
    --skip-pull) SKIP_PULL="true" ;;
    --seed)      RUN_SEED="true" ;;
    -h|--help)
      sed -n '3,13p' "$0"
      exit 0
      ;;
    *)
      if ! is_valid_service "$arg"; then
        echo "ERROR: Unknown option or service '$arg'." >&2
        echo "Allowed services: ${ALL_APP_SERVICES[*]}" >&2
        exit 1
      fi
      SERVICES+=("$arg")
      ;;
  esac
done

# 1. Verify Docker & Compose v2
if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker is not installed. Install Docker Engine + Compose plugin first." >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: Docker Compose v2 plugin (docker compose) is missing." >&2
  exit 1
fi

# 2. Verify .env exists & has real production secrets
if [ ! -f .env ]; then
  echo "ERROR: Missing .env in $SCRIPT_DIR. Create .env before running ./deploy.sh." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

NGINX_PORT="${NGINX_HOST_PORT:-8101}"

REQUIRED_VARS=(
  POSTGRES_USER
  POSTGRES_PASSWORD
  POSTGRES_DB
  REDIS_PASSWORD
  JWT_ACCESS_SECRET
  JWT_REFRESH_SECRET
  COOKIE_SECRET
  CSRF_SECRET
  CORS_ORIGINS
  ALLOWED_ORIGINS
  NEXT_PUBLIC_API_URL
)

for var_name in "${REQUIRED_VARS[@]}"; do
  val="${!var_name:-}"
  if [ -z "$val" ] || [[ "$val" == *"change_me"* ]] || [[ "$val" == *"replace_with"* ]] || [[ "$val" == *"your-domain.com"* ]]; then
    echo "ERROR: .env variable $var_name is empty or still uses a placeholder value." >&2
    exit 1
  fi
done

# 3. Zero-Overlap Port Guard on NGINX_HOST_PORT (only host port bound by this stack)
echo "[1/6] Checking host port 127.0.0.1:${NGINX_PORT} for overlap..."
OWNED_BY_MILKMANIA="false"
if docker port milkmania-nginx 80 2>/dev/null | grep -qE ":${NGINX_PORT}$"; then
  OWNED_BY_MILKMANIA="true"
fi

if [ "$OWNED_BY_MILKMANIA" = "false" ]; then
  if ss -tln | awk '{print $4}' | grep -qE "[:.]${NGINX_PORT}$"; then
    echo "ERROR: Host port ${NGINX_PORT} is ALREADY in use by another service!" >&2
    echo "Update NGINX_HOST_PORT in .env to one of these free ports:" >&2
    for p in $(seq 8100 8130); do
      ss -tln | awk '{print $4}' | grep -qE "[:.]${p}$" || echo "  FREE: $p"
    done | head -n 8 >&2
    exit 1
  fi
fi
echo "      Port 127.0.0.1:${NGINX_PORT} is safe (all DB/Redis/App ports stay internal inside Docker)."

# 4. Pre-deploy PostgreSQL snapshot if container already running
if docker ps --filter 'name=^/milkmania-postgres$' --format '{{.Names}}' | grep -qx 'milkmania-postgres'; then
  echo "[2/6] Taking pre-deploy PostgreSQL backup..."
  mkdir -p "$BACKUP_DIR"
  BACKUP_FILE="${BACKUP_DIR}/milkmania_$(date +%Y%m%d_%H%M%S).dump"
  docker exec milkmania-postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "$BACKUP_FILE"
  ls -lh "$BACKUP_FILE"
else
  echo "[2/6] Fresh database boot detected (no existing milkmania-postgres to snapshot)."
fi

# 5. Pull latest main branch
if [ "$SKIP_PULL" = "false" ] && [ -d .git ]; then
  echo "[3/6] Pulling latest origin/main..."
  git fetch origin main
  git pull --ff-only origin main
  echo "      Commit: $(git rev-parse --short HEAD)"
else
  echo "[3/6] Skipping git pull."
fi

# 6. Sequential Low-RAM Docker Build (protects co-hosted websites on shared VPS)
FULL_DEPLOY="false"
if [ "${#SERVICES[@]}" -eq 0 ]; then
  SERVICES=("${ALL_APP_SERVICES[@]}")
  FULL_DEPLOY="true"
fi

echo "[4/6] Building services sequentially: ${SERVICES[*]}"
for svc in "${SERVICES[@]}"; do
  echo "      -> Building ${svc}..."
  docker compose -f "$COMPOSE_FILE" --env-file .env build ${BUILD_ARGS[@]+"${BUILD_ARGS[@]}"} "$svc"
done

# 7. Ordered Startup (Postgres + Redis -> API migrations -> Web Apps -> Nginx)
echo "[5/6] Starting database, cache, API, web panels, and Nginx..."
docker compose -f "$COMPOSE_FILE" --env-file .env up -d postgres redis

echo "      Waiting for postgres & redis health..."
PG_OK="starting"
RD_OK="starting"
for _ in $(seq 1 30); do
  PG_OK="$(docker inspect -f '{{.State.Health.Status}}' milkmania-postgres 2>/dev/null || echo starting)"
  RD_OK="$(docker inspect -f '{{.State.Health.Status}}' milkmania-redis 2>/dev/null || echo starting)"
  if [ "$PG_OK" = "healthy" ] && [ "$RD_OK" = "healthy" ]; then
    break
  fi
  sleep 2
done
if [ "$PG_OK" != "healthy" ] || [ "$RD_OK" != "healthy" ]; then
  echo "ERROR: postgres ($PG_OK) or redis ($RD_OK) did not become healthy." >&2
  docker logs --tail 40 milkmania-postgres || true
  docker logs --tail 40 milkmania-redis || true
  exit 1
fi

RESTART_API="false"
for svc in "${SERVICES[@]}"; do
  if [ "$svc" = "api" ]; then
    RESTART_API="true"
  fi
done

if [ "$FULL_DEPLOY" = "true" ] || [ "$RESTART_API" = "true" ]; then
  docker compose -f "$COMPOSE_FILE" --env-file .env up -d --no-deps --force-recreate api
fi

echo "      Waiting for milkmania-api health (runs prisma migrate deploy on startup)..."
API_OK="starting"
for _ in $(seq 1 45); do
  API_OK="$(docker inspect -f '{{.State.Health.Status}}' milkmania-api 2>/dev/null || echo starting)"
  if [ "$API_OK" = "healthy" ]; then
    break
  fi
  sleep 2
done
if [ "$API_OK" != "healthy" ]; then
  echo "ERROR: milkmania-api did not become healthy (status: $API_OK)." >&2
  docker logs --tail 60 milkmania-api || true
  exit 1
fi

if [ "$RUN_SEED" = "true" ]; then
  echo "      Running one-time initial database seed..."
  docker exec -w /app/apps/api -e ALLOW_PROD_SEED=true milkmania-api \
    ./node_modules/.bin/tsx prisma/seed.ts
fi

WEB_SERVICES=()
for svc in "${SERVICES[@]}"; do
  if [ "$svc" != "api" ]; then
    WEB_SERVICES+=("$svc")
  fi
done

if [ "${#WEB_SERVICES[@]}" -gt 0 ]; then
  docker compose -f "$COMPOSE_FILE" --env-file .env up -d --no-deps --force-recreate "${WEB_SERVICES[@]}"
fi

docker compose -f "$COMPOSE_FILE" --env-file .env up -d --no-deps --force-recreate nginx

# 8. Live Verification
echo "[6/6] Verifying container status & local loopback health..."
docker compose -f "$COMPOSE_FILE" --env-file .env ps
sleep 3
if command -v curl >/dev/null 2>&1; then
  ADMIN_PATH="${ADMIN_BASE_PATH:-/admin}"
  echo "      API readiness:    $(curl -sS -w ' [HTTP %{http_code}]' "http://127.0.0.1:${NGINX_PORT}/api/v1/health/ready" || echo 'FAILED')"
  echo "      Storefront (/):   HTTP $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${NGINX_PORT}/" || echo '000')"
  echo "      Legacy /store:    HTTP $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${NGINX_PORT}/store" || echo '000')"
  echo "      Admin Login:      HTTP $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${NGINX_PORT}${ADMIN_PATH}/login" || echo '000')"
  echo "      Legacy /login:    HTTP $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${NGINX_PORT}/login" || echo '000')"
  echo "      SEO robots.txt:   HTTP $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${NGINX_PORT}/robots.txt" || echo '000')"
  echo "      SEO sitemap.xml:  HTTP $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${NGINX_PORT}/sitemap.xml" || echo '000')"
else
  echo "      curl not found; verify manually with: wget -qO- http://127.0.0.1:${NGINX_PORT}/api/v1/health/ready"
fi
echo "Deploy complete on 127.0.0.1:${NGINX_PORT}."
