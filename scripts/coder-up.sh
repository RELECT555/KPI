#!/usr/bin/env bash
# Поднимает (или обновляет) KPI на Coder-воркспейсе одной командой.
#
#   bash scripts/coder-up.sh          # поднять, в том числе после перезапуска воркспейса
#   bash scripts/coder-up.sh --pull   # сначала забрать свежий код из Git
#   bash scripts/coder-up.sh --prod   # лёгкий режим: сборка и одна реплика api, меньше RAM
#   bash scripts/coder-up.sh --stop   # остановить приложение и базу (данные остаются)
#
# База переживает перезапуск воркспейса: её файлы лежат в ~/.kpi, а не в томе Docker.
# Подробности: docs/coder.md
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
KPI_HOME="${KPI_HOME:-$HOME/.kpi}"
PGDATA_DIR="$KPI_HOME/pgdata"
BACKUP_DIR="$KPI_HOME/backups"
DB_ID_FILE="$KPI_HOME/db.id"
PID_FILE="$KPI_HOME/kpi.pid"
LOG="$KPI_HOME/kpi.log"
PG_CONTAINER=kpi-postgres
PG_IMAGE=postgres:16-alpine
BACKUPS_KEPT=10

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\n\033[1;33mВнимание: %s\033[0m\n' "$*" >&2; }
fail() { printf '\n\033[1;31mОшибка: %s\033[0m\n' "$*" >&2; exit 1; }

port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

# The saved pid may belong to an unrelated process after a workspace restart,
# so it counts only while that process still runs from this checkout.
stop_app() {
  [ -f "$PID_FILE" ] || return 0
  local pid
  pid="$(cat "$PID_FILE")"
  if [ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" = "$ROOT" ]; then
    step "Останавливаю запущенное приложение"
    kill -TERM -- "-$pid" 2>/dev/null || true
    for _ in $(seq 1 30); do
      kill -0 -- "-$pid" 2>/dev/null || break
      sleep 1
    done
    kill -KILL -- "-$pid" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
}

psql_value() { docker exec "$PG_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -Atc "$1"; }

start_container() {
  mkdir -p "$PGDATA_DIR"
  # Pulled here, so that a failed download is not mistaken for a broken mount.
  docker image inspect "$PG_IMAGE" >/dev/null 2>&1 || docker pull "$PG_IMAGE" ||
    fail "не скачался образ $PG_IMAGE."

  # A Docker daemon outside the workspace (a sidecar) resolves bind mounts on
  # its own disk: the data would silently vanish, so prove the mount is ours.
  local token
  token="$$-$(date +%s)"
  echo "$token" >"$KPI_HOME/probe"
  [ "$(docker run --rm -v "$KPI_HOME:/probe:ro" "$PG_IMAGE" cat /probe/probe 2>/dev/null)" = "$token" ] ||
    fail "Docker не видит папку $KPI_HOME этого воркспейса, база в ней не сохранится. Укажите во внешнем Postgres DATABASE_URL в apps/api/.env (см. docs/coder.md)."
  rm -f "$KPI_HOME/probe"

  if docker container inspect "$PG_CONTAINER" >/dev/null 2>&1; then
    # Removing the container is safe: the data lives in the bind mount.
    docker stop "$PG_CONTAINER" >/dev/null
    docker rm "$PG_CONTAINER" >/dev/null
  fi
  port_busy "$DB_PORT" &&
    fail "порт $DB_PORT занят другим Postgres (например, от соседнего проекта). Поменяйте порт в DATABASE_URL в apps/api/.env, скажем на 5433."

  POSTGRES_PASSWORD="$DB_PASSWORD" docker run -d --name "$PG_CONTAINER" \
    --restart unless-stopped --memory 320m \
    -p "127.0.0.1:$DB_PORT:5432" \
    -e POSTGRES_USER="$DB_USER" -e POSTGRES_PASSWORD -e POSTGRES_DB="$DB_NAME" \
    -v "$PGDATA_DIR:/var/lib/postgresql/data" \
    "$PG_IMAGE" \
    -c shared_buffers=48MB -c effective_cache_size=192MB -c work_mem=4MB \
    -c maintenance_work_mem=32MB -c max_connections=60 -c autovacuum_max_workers=2 \
    >/dev/null

  for i in $(seq 1 60); do
    # Over TCP: while initialising, the image listens on its socket only.
    docker exec "$PG_CONTAINER" pg_isready -h 127.0.0.1 -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1 && break
    [ "$i" -eq 60 ] && fail "PostgreSQL не поднялся за 2 минуты. Смотрите: docker logs $PG_CONTAINER"
    sleep 2
  done

  local id
  id="$(psql_value 'SELECT system_identifier FROM pg_control_system()')"
  if [ ! -f "$DB_ID_FILE" ]; then
    echo "Создана новая база в $PGDATA_DIR."
  elif [ "$(cat "$DB_ID_FILE")" = "$id" ]; then
    echo "База на месте: $PGDATA_DIR."
  else
    warn "база создана заново, прежние данные пропали из $PGDATA_DIR. Копии: $BACKUP_DIR"
  fi
  echo "$id" >"$DB_ID_FILE"
}

backup_database() {
  [ "$(psql_value "SELECT to_regclass('public.users') IS NOT NULL")" = t ] || return 0
  step "Сохраняю копию базы перед миграциями"
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  local file
  file="$BACKUP_DIR/$DB_NAME-$(date +%Y%m%d-%H%M%S).dump"
  docker exec "$PG_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc >"$file.part"
  mv "$file.part" "$file"
  echo "$file"
  ls -1t "$BACKUP_DIR"/*.dump | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f
}

main() {
  cd "$ROOT"

  local pull=false prod=false stop=false arg
  for arg in "$@"; do
    case "$arg" in
      --pull) pull=true ;;
      --prod) prod=true ;;
      --stop) stop=true ;;
      -h | --help) sed -n '2,10p' "${BASH_SOURCE[0]}"; exit 0 ;;
      *) fail "неизвестный аргумент: $arg" ;;
    esac
  done

  mkdir -p "$KPI_HOME"

  if $stop; then
    stop_app
    if docker container inspect "$PG_CONTAINER" >/dev/null 2>&1; then
      docker stop "$PG_CONTAINER" >/dev/null
    fi
    echo "Остановлено. Данные базы сохранены в $PGDATA_DIR."
    exit 0
  fi

  if $pull; then
    step "Обновляю код из Git"
    [ -z "$(git status --porcelain --untracked-files=no)" ] ||
      fail "есть незакоммиченные изменения. Сохраните их (git stash) и запустите снова."
    git pull --ff-only
    # The pull may have changed this very script: continue with the new one.
    local rest=()
    for arg in "$@"; do [ "$arg" = --pull ] || rest+=("$arg"); done
    exec bash "$ROOT/scripts/coder-up.sh" ${rest[@]+"${rest[@]}"}
  fi
  echo "Ветка: $(git branch --show-current), коммит: $(git log --oneline -1)"

  command -v node >/dev/null || fail "не найден Node.js. Нужна версия 22 или новее."
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] ||
    fail "Node.js $(node -v) слишком старый, нужна версия 22 или новее."
  # npm < 11 drops other platforms' native bindings from the lockfile.
  local npm=(npm)
  [ "$(npm -v | cut -d. -f1)" -ge 11 ] || npm=(npx -y npm@11)

  if [ ! -f apps/api/.env ]; then
    step "Создаю apps/api/.env"
    cp apps/api/.env.example apps/api/.env
    printf '\n# Сгенерирован scripts/coder-up.sh для этого стенда.\nAUTH_JWT_SECRET=%s\n' \
      "$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')" >>apps/api/.env
    chmod 600 apps/api/.env
  fi
  [ -f apps/web/.env ] || cp apps/web/.env.example apps/web/.env

  local db_parts
  db_parts="$(node --env-file=apps/api/.env -e '
    const u = new URL(process.env.DATABASE_URL);
    for (const v of [u.hostname, u.port || "5432", u.username, u.password, u.pathname.slice(1)])
      console.log(decodeURIComponent(v));
  ')" || fail "не читается DATABASE_URL из apps/api/.env"
  { read -r DB_HOST; read -r DB_PORT; read -r DB_USER; read -r DB_PASSWORD; read -r DB_NAME; } <<<"$db_parts"

  stop_app

  local managed=false
  case "$DB_HOST" in
    127.0.0.1 | localhost | '[::1]')
      step "Запускаю PostgreSQL"
      if docker info >/dev/null 2>&1; then
        managed=true
        # Already ours and running (a re-run without a restart): leave it alone.
        if [ "$(docker port "$PG_CONTAINER" 5432 2>/dev/null)" = "127.0.0.1:$DB_PORT" ]; then
          echo "PostgreSQL уже работает."
        else
          start_container
        fi
      elif port_busy "$DB_PORT"; then
        warn "Docker не отвечает, использую Postgres на порту $DB_PORT. Сохранность его данных скрипт не контролирует."
      else
        fail "Docker не отвечает. Попробуйте: sudo service docker start"
      fi
      ;;
    *) step "Использую внешний PostgreSQL: $DB_HOST:$DB_PORT/$DB_NAME" ;;
  esac

  # `npm ci` never rewrites the lockfile, so `--pull` stays possible.
  local deps_stamp=node_modules/.kpi-deps deps
  deps="$(cat package-lock.json package.json apps/*/package.json packages/*/package.json | sha256sum | cut -d' ' -f1)"
  if [ "$(cat "$deps_stamp" 2>/dev/null)" != "$deps" ]; then
    step "Ставлю зависимости"
    "${npm[@]}" ci --no-audit --no-fund
    echo "$deps" >"$deps_stamp"
  fi

  if $managed; then backup_database; fi
  step "Применяю миграции"
  npm run migrate

  # Known test passwords: only into an empty database that this script runs.
  if $managed && [ "$(psql_value 'SELECT count(*) FROM users')" = 0 ]; then
    step "База пустая: создаю тестовые учётные записи"
    npm run seed-dev
  fi

  # --prod runs one api replica; the dev run needs the second one as well.
  local port ports=(3000 8000)
  $prod || ports+=(8010)
  for port in "${ports[@]}"; do
    ! port_busy "$port" ||
      fail "порт $port занят другим процессом. Остановите его (например, запущенный вручную npm run dev)."
  done

  local run=(npm run dev)
  if $prod; then
    step "Собираю приложение"
    NODE_OPTIONS="--max-old-space-size=1024" npm run build:packages
    NODE_OPTIONS="--max-old-space-size=1024" npm run build -w @kpi/api
    NODE_OPTIONS="--max-old-space-size=1024" npm run build -w @kpi/web
    run=(npm run dev -- --built)
  fi

  step "Запускаю приложение (лог: $LOG)"
  # Its own process group, so that --stop and the next run end every child.
  setsid nohup "${run[@]}" >"$LOG" 2>&1 </dev/null &
  local pid=$!
  echo "$pid" >"$PID_FILE"

  step "Жду, пока приложение ответит"
  for _ in $(seq 1 60); do
    if curl -fsS http://127.0.0.1:8000/readiness >/dev/null 2>&1 &&
      curl -fsS http://127.0.0.1:3000/ >/dev/null 2>&1; then
      printf '\n\033[1;32mГотово.\033[0m Откройте порт 3000 через «Open ports» в Coder.\n'
      echo "Лог: tail -f $LOG"
      exit 0
    fi
    kill -0 "$pid" 2>/dev/null || break
    sleep 3
  done
  tail -n 40 "$LOG" >&2
  fail "приложение не ответило. Полный лог: $LOG"
}

main "$@"
