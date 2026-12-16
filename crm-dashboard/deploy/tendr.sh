#!/bin/bash
# Run Tendr (the support CRM) on the Mac mini, next to PoultryBook, the same way bin/pb.sh runs PoultryBook PROD.
#   ~/Tendr/bin/tendr.sh start | stop | restart | status | update | backup | logs
#
#   app       node server :5190 on 127.0.0.1 (screens + /api), from ~/Tendr/app/crm-dashboard, settings ~/Tendr/tendr.env
#   database  tendr (role tendr) in PoultryBook's Docker postgres (127.0.0.1:5432)
#   sign-in   realm tendr in PoultryBook's PROD Keycloak keycloak-prod (:8181, public: poultrybook-login.sohelchicken.in)
#   internet  Cloudflare tunnel "tendr": tendr.sohelchicken.in -> :5190 (LaunchDaemon in.tendr.tunnel)
#   keeper    LaunchAgent in.tendr.app runs "tendr.sh start" every 5 minutes: starts Tendr if it is not running
#
# Tendr never starts, stops or recreates PoultryBook's containers: PoultryBook's own keeper looks after them.
set -uo pipefail
umask 077

T="$HOME/Tendr"; APP="$T/app/crm-dashboard"; RUN="$T/run"; LOGS="$T/logs"; ENVFILE="$T/tendr.env"
PBINFRA="$HOME/PoultryBook/infra"
PORT=5190
mkdir -p "$RUN" "$LOGS"
export PATH="/Applications/Docker.app/Contents/Resources/bin:$HOME/.local/node/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
NODE="$(command -v node || true)"

alive() { [ -f "$RUN/tendr.pid" ] && kill -0 "$(cat "$RUN/tendr.pid")" 2>/dev/null; }
healthy() { curl -fsS -m 3 "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q '"ok":true'; }
stamp() { date '+%Y-%m-%d %H:%M:%S'; }

db_ready() {
  (cd "$PBINFRA" && docker compose exec -T postgres pg_isready -q -U poultrybook_owner) >/dev/null 2>&1
}

start() {
  # the keeper calls this every 5 minutes: say nothing when all is well (only on a terminal)
  if alive && healthy; then [ -t 1 ] && echo "Tendr is running (pid $(cat "$RUN/tendr.pid"))"; return 0; fi
  [ -n "$NODE" ] || { echo "$(stamp) node not found (expected ~/.local/node/bin/node)"; return 1; }
  [ -s "$ENVFILE" ] || { echo "$(stamp) No $ENVFILE - run install-mac.sh first"; return 1; }
  [ -f "$APP/dist/index.html" ] || { echo "$(stamp) Not built - run tendr.sh update"; return 1; }
  if ! db_ready; then echo "$(stamp) PoultryBook's postgres is not up yet (Docker Desktop running?) - will try again"; return 1; fi
  alive && { echo "$(stamp) Tendr is running but not answering - restarting"; stop; }
  # a left-over process on the port (started by hand) would keep the new one from listening
  local p; p=$(lsof -nP -t -iTCP:$PORT -sTCP:LISTEN 2>/dev/null); [ -n "$p" ] && kill $p 2>/dev/null && sleep 1
  echo "$(stamp) Starting Tendr on :$PORT"
  (cd "$APP" && set -a && . "$ENVFILE" && set +a && export PORT HOST=127.0.0.1 NODE_ENV=production &&
    exec nohup "$NODE" server/index.js) >> "$LOGS/tendr.log" 2>&1 < /dev/null &
  echo $! > "$RUN/tendr.pid"
  for _ in $(seq 1 30); do
    healthy && { echo "$(stamp) Tendr is up: http://127.0.0.1:$PORT (public $(grep '^APP_URL=' "$ENVFILE" | cut -d= -f2- | tr -d "'"))"; return 0; }
    alive || { echo "$(stamp) Tendr stopped while starting; see $LOGS/tendr.log"; tail -20 "$LOGS/tendr.log"; return 1; }
    sleep 1
  done
  echo "$(stamp) Tendr did not answer within 30 s; see $LOGS/tendr.log"; return 1
}

stop() {
  if alive; then
    local pid; pid=$(cat "$RUN/tendr.pid"); echo "Stopping Tendr (pid $pid)"; kill "$pid"
    for _ in $(seq 1 15); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -0 "$pid" 2>/dev/null && kill -9 "$pid"
  fi
  rm -f "$RUN/tendr.pid"; return 0
}

status() {
  if alive; then echo "app:      running, pid $(cat "$RUN/tendr.pid")"; else echo "app:      NOT running"; fi
  if healthy; then echo "health:   ok (http://127.0.0.1:$PORT/api/health)"; else echo "health:   NOT answering"; fi
  if db_ready; then echo "database: postgres up"; else echo "database: postgres NOT up"; fi
  if curl -fsS -m 3 http://127.0.0.1:8181/realms/tendr/.well-known/openid-configuration >/dev/null 2>&1; then echo "sign-in:  Keycloak realm tendr up"; else echo "sign-in:  Keycloak realm tendr NOT answering"; fi
  if pgrep -f "cloudflared.*Tendr/cloudflared/config.yml" >/dev/null; then echo "tunnel:   running"; else echo "tunnel:   NOT running (sudo launchctl bootstrap system /Library/LaunchDaemons/in.tendr.tunnel.plist)"; fi
  launchctl print "gui/$(id -u)/in.tendr.app" >/dev/null 2>&1 && echo "keeper:   on" || echo "keeper:   off"
  launchctl print "gui/$(id -u)/in.tendr.backup" >/dev/null 2>&1 && echo "backups:  nightly on, latest $(ls -t "$T/backups" 2>/dev/null | head -1)" || echo "backups:  nightly off"
  (cd "$APP" 2>/dev/null && echo "version:  $(git log -1 --format='%h %s (%cr)')")
}

# Pull the latest code, build, restart. If the new build does not come up, go back to the one that worked.
update() {
  cd "$T/app" || { echo "No checkout in $T/app"; return 1; }
  local before; before=$(git rev-parse HEAD)
  git pull --ff-only || { echo "git pull failed - nothing changed"; return 1; }
  build || { echo "Build failed - going back to $before"; git checkout -q "$before" && build; return 1; }
  stop; start && return 0
  echo "New version did not start - going back to ${before:0:7}"
  git checkout -q "$before" && build && stop && start
  return 1
}
build() {
  (cd "$APP" && npm ci --no-audit --no-fund >> "$LOGS/build.log" 2>&1 && npm run build >> "$LOGS/build.log" 2>&1) \
    || { tail -20 "$LOGS/build.log"; return 1; }
  echo "Built $(cd "$APP" && git log -1 --format='%h %s')"
}

case "${1:-status}" in
  start) start ;;
  stop) stop ;;
  restart) stop; start ;;
  status) status ;;
  update) update ;;
  build) build ;;
  backup) "$T/bin/tendr-backup.sh" ;;
  logs) tail -n "${2:-80}" -f "$LOGS/tendr.log" ;;
  *) echo "usage: tendr.sh start|stop|restart|status|update|backup|logs"; exit 2 ;;
esac
