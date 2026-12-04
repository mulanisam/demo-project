#!/bin/bash
# Put Tendr (support CRM) on the Mac mini at https://tendr.sohelchicken.in, next to PoultryBook and using
# PoultryBook's Docker postgres and PROD Keycloak. Safe to run again: what exists is kept.
#
#   curl -fsSL https://raw.githubusercontent.com/mulanisam/demo-project/ccr-bcc5e986-vat6kc/crm-dashboard/deploy/install-mac.sh -o /tmp/tendr-install.sh
#   bash /tmp/tendr-install.sh you@example.com "Your Name"
#   (or, with the repo already in ~/Tendr/app: ~/Tendr/app/crm-dashboard/deploy/install-mac.sh you@example.com "Your Name")
#
# What it does (nothing public - the two owner steps at the end make it reachable on the internet):
#   1  ~/Tendr/{app,bin,run,logs,backups,cloudflared}; the code checked out in ~/Tendr/app
#   2  database tendr + role tendr in PoultryBook's postgres (random password, only in ~/Tendr/tendr.env)
#   3  ~/Tendr/tendr.env (mode 600): addresses, database, Keycloak client
#   4  Keycloak realm tendr + client tendr-web on keycloak-prod; your sign-in (temporary password in ~/Tendr/first-login.txt)
#   5  build; LaunchAgents in.tendr.app (keeper, every 5 min) and in.tendr.backup (nightly 02:47); start
#   6  Cloudflare tunnel "tendr" created and its config written (~/Tendr/cloudflared/config.yml)
set -euo pipefail
umask 077
REPO="${TENDR_REPO:-https://github.com/mulanisam/demo-project.git}"
BRANCH="${TENDR_BRANCH:-ccr-bcc5e986-vat6kc}"
HOST_NAME="${TENDR_HOST:-tendr.sohelchicken.in}"
LOGIN_HOST="${TENDR_LOGIN_HOST:-poultrybook-login.sohelchicken.in}"
T="$HOME/Tendr"; APP="$T/app/crm-dashboard"; ENVFILE="$T/tendr.env"; PBINFRA="$HOME/PoultryBook/infra"
export PATH="/Applications/Docker.app/Contents/Resources/bin:$HOME/.local/node/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
CLOUDFLARED="$(command -v cloudflared || echo "$HOME/.local/bin/cloudflared")"
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
die() { printf '\033[31m%s\033[0m\n' "$*"; exit 1; }

say "0. Checks"
[ "$(uname)" = Darwin ] || die "Run this on the Mac mini."
command -v docker >/dev/null || die "docker not found - is Docker Desktop installed?"
command -v node >/dev/null || die "node not found (PoultryBook uses ~/.local/node/bin)"
node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' || die "node 20 or newer needed (have $(node -v))"
command -v git >/dev/null || die "git not found"
[ -f "$PBINFRA/docker-compose.yml" ] || die "PoultryBook infra not found at $PBINFRA"
running=$(cd "$PBINFRA" && docker compose ps --status running --services 2>/dev/null || true)
grep -qx postgres <<<"$running" || die "PoultryBook's postgres is not running (cd $PBINFRA && docker compose ps)"
grep -qx keycloak-prod <<<"$running" || die "PoultryBook's keycloak-prod is not running (pb.sh prod-start)"
curl -fsS -m 5 http://127.0.0.1:8181/health/ready >/dev/null 2>&1 || curl -fsS -m 5 http://127.0.0.1:8181/realms/master >/dev/null || die "Keycloak :8181 does not answer"
p=$(lsof -nP -t -iTCP:5190 -sTCP:LISTEN 2>/dev/null | head -1 || true)
if [ -n "$p" ] && ! ps -o command= -p "$p" | grep -q 'server/index.js'; then die "Something other than Tendr is using port 5190"; fi
echo "ok: macOS, docker, node $(node -v), postgres, keycloak-prod"

say "1. Folders and code"
mkdir -p "$T"/{bin,run,logs,backups,cloudflared}
if [ -d "$T/app/.git" ]; then
  (cd "$T/app" && git fetch -q origin "$BRANCH" && git checkout -q "$BRANCH" && git pull -q --ff-only origin "$BRANCH")
else
  git clone -q --branch "$BRANCH" "$REPO" "$T/app"
fi
echo "code: $(cd "$T/app" && git log -1 --format='%h %s')"
cp "$APP/deploy/tendr.sh" "$APP/deploy/tendr-backup.sh" "$T/bin/"; chmod 700 "$T/bin/"*.sh

set_var() { # NAME value - set in tendr.env, keeping everything else
  touch "$ENVFILE"; chmod 600 "$ENVFILE"
  grep -v "^$1=" "$ENVFILE" > "$ENVFILE.tmp" || true
  printf '%s=%s\n' "$1" "$2" >> "$ENVFILE.tmp"; mv "$ENVFILE.tmp" "$ENVFILE"; chmod 600 "$ENVFILE"
}
has_var() { grep -q "^$1=" "$ENVFILE" 2>/dev/null; }
psql_owner() { (cd "$PBINFRA" && docker compose exec -T postgres psql -U poultrybook_owner -d postgres -v ON_ERROR_STOP=1 -qtA "$@"); }

say "2. Database tendr (in PoultryBook's postgres)"
if ! has_var DATABASE_URL; then
  pw=$(openssl rand -hex 24)
  if [ "$(echo "SELECT 1 FROM pg_roles WHERE rolname='tendr'" | psql_owner)" = 1 ]; then
    echo "ALTER ROLE tendr WITH LOGIN PASSWORD '$pw';" | psql_owner; echo "role tendr: existed, new password set"
  else
    echo "CREATE ROLE tendr WITH LOGIN PASSWORD '$pw';" | psql_owner; echo "role tendr: created"
  fi
  set_var DATABASE_URL "postgres://tendr:$pw@127.0.0.1:5432/tendr"
fi
if [ "$(echo "SELECT 1 FROM pg_database WHERE datname='tendr'" | psql_owner)" = 1 ]; then echo "database tendr: exists"; else
  echo "CREATE DATABASE tendr OWNER tendr;" | psql_owner
  echo "REVOKE ALL ON DATABASE tendr FROM PUBLIC;" | psql_owner
  echo "database tendr: created"
fi

say "3. Settings ($ENVFILE)"
set_var APP_URL "https://$HOST_NAME"
set_var KEYCLOAK_ISSUER "https://$LOGIN_HOST/realms/tendr"
set_var KEYCLOAK_INTERNAL_URL "http://127.0.0.1:8181"
set_var KEYCLOAK_CLIENT_ID tendr-web
has_var TZ_REPORTS || set_var TZ_REPORTS Asia/Kolkata
has_var TENDR_SAMPLE_DATA || set_var TENDR_SAMPLE_DATA true
echo "APP_URL https://$HOST_NAME, sign-in https://$LOGIN_HOST/realms/tendr"

say "4. Keycloak realm tendr (keycloak-prod)"
TENDR_HOME="$T" APP_URL="https://$HOST_NAME" bash "$APP/deploy/setup-keycloak.sh" "$@"

say "5. Build, keeper, nightly backup, start"
"$T/bin/tendr.sh" build
for job in in.tendr.app in.tendr.backup; do
  cp "$APP/deploy/$job.plist" "$HOME/Library/LaunchAgents/"
  sed -i '' "s#/Users/samir#$HOME#g" "$HOME/Library/LaunchAgents/$job.plist"
  launchctl bootout "gui/$(id -u)/$job" 2>/dev/null || true
done
"$T/bin/tendr.sh" stop >/dev/null
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/in.tendr.backup.plist"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/in.tendr.app.plist"
for _ in $(seq 1 40); do curl -fsS -m 2 http://127.0.0.1:5190/api/health >/dev/null 2>&1 && break; sleep 1; done
curl -fsS -m 2 http://127.0.0.1:5190/api/health >/dev/null || { tail -30 "$T/logs/tendr.log" "$T/logs/keeper.log" 2>/dev/null; die "Tendr did not start - see above"; }
echo "Tendr is running on this Mac: http://127.0.0.1:5190"

say "6. Cloudflare tunnel \"tendr\""
tunnel_id=""
if [ -x "$CLOUDFLARED" ] && [ -f "$HOME/.cloudflared/cert.pem" ]; then
  tid() { "$CLOUDFLARED" tunnel list -o json 2>/dev/null | python3 -c 'import json,sys; print(next((t["id"] for t in json.load(sys.stdin) if t["name"]=="tendr"), ""))'; }
  tunnel_id=$(tid)
  if [ -z "$tunnel_id" ]; then "$CLOUDFLARED" tunnel create tendr >/dev/null; tunnel_id=$(tid); echo "tunnel tendr: created ($tunnel_id)"; else echo "tunnel tendr: exists ($tunnel_id)"; fi
  sed -e "s#__TUNNEL_ID__#$tunnel_id#g" -e "s#__HOME__#$HOME#g" "$APP/deploy/cloudflared/config.yml.template" > "$T/cloudflared/config.yml"
  chmod 644 "$T/cloudflared/config.yml"
  "$CLOUDFLARED" tunnel --config "$T/cloudflared/config.yml" ingress validate >/dev/null && echo "config: $T/cloudflared/config.yml (valid)"
  sed "s#/Users/samir#$HOME#g; s#<string>samir</string>#<string>$(id -un)</string>#" "$APP/deploy/cloudflared/in.tendr.tunnel.plist" > "$T/cloudflared/in.tendr.tunnel.plist"
  chmod 644 "$T/cloudflared/in.tendr.tunnel.plist"
else
  echo "cloudflared or its login (~/.cloudflared/cert.pem) missing - set up as for PoultryBook, then run this again"
fi

say "Done on this Mac. Two owner steps put it on the internet:"
cat <<EOF

  1. DNS name for the tunnel (one time):
       $CLOUDFLARED tunnel route dns tendr $HOST_NAME

  2. Start the tunnel now and at every boot:
       sudo cp $T/cloudflared/in.tendr.tunnel.plist /Library/LaunchDaemons/
       sudo launchctl bootstrap system /Library/LaunchDaemons/in.tendr.tunnel.plist

  Then open https://$HOST_NAME and sign in.
$( [ -f "$T/first-login.txt" ] && echo "  Your first sign-in: cat $T/first-login.txt  (Keycloak asks for a new password; delete the file after)")
  The first person to sign in becomes Tendr's admin.

  Every day:   ~/Tendr/bin/tendr.sh status | restart | logs | backup
  New version: ~/Tendr/bin/tendr.sh update   (pulls, builds, restarts; goes back if the new one does not start)
EOF
