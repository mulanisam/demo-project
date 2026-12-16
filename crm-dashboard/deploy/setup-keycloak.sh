#!/bin/bash
# Creates Tendr's realm on PoultryBook's PROD Keycloak (docker compose service keycloak-prod, :8181),
# the same way infra/keycloak/setup-realms.sh makes PoultryBook's. Safe to run again: what exists is left alone.
#
#   ~/Tendr/app/crm-dashboard/deploy/setup-keycloak.sh [owner-email "Owner Name"]
#
#   realm tendr       Tendr's sign-ins. Self sign-up ON (like PoultryBook PROD): anyone can make a sign-in, then
#                     creates their business in the app (14-day trial). A business's admin adds staff from Settings > People.
#   client tendr-web  confidential, code flow + PKCE, redirect https://tendr.sohelchicken.in/*; its service
#                     account manages the realm's users (Settings > People: add, password, switch off).
#                     Secret written to ~/Tendr/tendr.env as KEYCLOAK_CLIENT_SECRET (never printed, never in git).
#   owner sign-in     with a temporary password in ~/Tendr/first-login.txt (Keycloak asks for a new one). This sign-in
#                     is Tendr's SUPER ADMIN (TENDR_PLATFORM_SUBS in tendr.env): the console at /#/console.
#
# Testing elsewhere: KCADM=/path/to/kcadm.sh KC_SERVER=http://localhost:8181 KC_ADMIN_PASSWORD=... TENDR_HOME=... APP_URL=...
set -euo pipefail
TENDR="${TENDR_HOME:-$HOME/Tendr}"; ENVFILE="$TENDR/tendr.env"
PBINFRA="${PB_INFRA:-$HOME/PoultryBook/infra}"
APP_URL="${APP_URL:-https://tendr.sohelchicken.in}"
REALM=tendr; CLIENT=tendr-web
export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
umask 077; mkdir -p "$TENDR"

if [ -n "${KCADM:-}" ]; then
  kc() { "$KCADM" "$@"; }
  printf '%s' "${KC_ADMIN_PASSWORD:?}" | "$KCADM" config credentials --server "${KC_SERVER:-http://localhost:8181}" --realm master --user admin --password "$(cat)" >/dev/null
else
  kc() { (cd "$PBINFRA" && docker compose exec -T keycloak-prod /opt/keycloak/bin/kcadm.sh "$@"); }
  # PROD Keycloak admin password from PoultryBook's infra/.env, passed on stdin so it is not on a command line
  grep -E '^KEYCLOAK_PROD_ADMIN_PASSWORD=' "$PBINFRA/.env" | cut -d= -f2- | tr -d '\r\n' \
    | (cd "$PBINFRA" && docker compose exec -T keycloak-prod sh -c 'read -r p; /opt/keycloak/bin/kcadm.sh config credentials --server http://localhost:8080 --realm master --user admin --password "$p"') >/dev/null
fi

set_var() { # file NAME value (single-quoted, so spaces and brackets are safe when the file is sourced)
  touch "$1"; chmod 600 "$1"
  grep -v "^$2=" "$1" > "$1.tmp" || true
  printf "%s='%s'\n" "$2" "${3//\'/}" >> "$1.tmp"; mv "$1.tmp" "$1"; chmod 600 "$1"
}

if kc get "realms/$REALM" >/dev/null 2>&1; then echo "realm $REALM: exists"; else
  kc create realms -s realm=$REALM -s displayName=Tendr -s enabled=true -s registrationAllowed=false \
    -s loginWithEmailAllowed=true -s duplicateEmailsAllowed=false -s bruteForceProtected=true \
    -s sslRequired=external -s accessTokenLifespan=900 >/dev/null
  echo "realm $REALM: created"
fi
theme=keycloak.v2
# a "tendr" sign-in theme is used if one is ever mounted into keycloak-prod; otherwise Keycloak's own
if [ -z "${KCADM:-}" ] && (cd "$PBINFRA" && docker compose exec -T keycloak-prod test -d /opt/keycloak/themes/tendr) 2>/dev/null; then theme=tendr; fi
kc update "realms/$REALM" -s loginTheme=$theme -s rememberMe=true -s 'passwordPolicy=length(8)' -s resetPasswordAllowed=false \
  -s registrationAllowed=true -s registrationEmailAsUsername=true -s duplicateEmailsAllowed=false -s editUsernameAllowed=false >/dev/null
echo "realm $REALM: sign-in theme $theme, self sign-up on, remember me, 8-character passwords"
# Email checks and "forgot password" need an outgoing mail server: on when ~/Tendr/smtp.env exists
# (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM) - or reuse PoultryBook's.
smtp="$TENDR/smtp.env"; [ -f "$smtp" ] || smtp="$HOME/PoultryBook/secrets/smtp.env"
if [ -f "$smtp" ]; then
  ( set -a; . "$smtp"; set +a
    kc update "realms/$REALM" -s verifyEmail=true -s resetPasswordAllowed=true \
      -s "smtpServer.host=$SMTP_HOST" -s "smtpServer.port=${SMTP_PORT:-587}" -s "smtpServer.from=$SMTP_FROM" \
      -s 'smtpServer.fromDisplayName=Tendr' -s 'smtpServer.starttls=true' -s 'smtpServer.auth=true' \
      -s "smtpServer.user=$SMTP_USER" -s "smtpServer.password=$SMTP_PASSWORD" >/dev/null )
  echo "realm $REALM: email checks and forgot-password on"
fi

if [ -n "$(kc get clients -r $REALM -q clientId=$CLIENT --fields id --format csv --noquotes)" ]; then echo "client $CLIENT: exists"; else
  kc create clients -r $REALM -s clientId=$CLIENT -s enabled=true -s publicClient=false -s serviceAccountsEnabled=true \
    -s standardFlowEnabled=true -s directAccessGrantsEnabled=false -s implicitFlowEnabled=false \
    -s 'attributes."pkce.code.challenge.method"=S256' >/dev/null
  kc add-roles -r $REALM --uusername "service-account-$CLIENT" --cclientid realm-management \
    --rolename manage-users --rolename view-users >/dev/null
  echo "client $CLIENT: created"
fi
cid=$(kc get clients -r $REALM -q clientId=$CLIENT --fields id --format csv --noquotes | tr -d '\r')
# addresses can change (APP_URL): set every run
kc update "clients/$cid" -r $REALM -s "redirectUris=[\"$APP_URL/auth/callback\"]" -s "webOrigins=[\"$APP_URL\"]" \
  -s "attributes.\"post.logout.redirect.uris\"=$APP_URL/*" -s "rootUrl=$APP_URL" -s "baseUrl=$APP_URL/" >/dev/null
# Keycloak 26.8.2+ refuses Admin API tokens unless the client has the kc-admin-api scope
admin_scope=$(kc get client-scopes -r $REALM --fields id,name --format csv --noquotes | awk -F, '$2=="kc-admin-api"{print $1}' | tr -d '\r')
[ -n "$admin_scope" ] && kc update "clients/$cid/default-client-scopes/$admin_scope" -r $REALM >/dev/null && echo "client $CLIENT: kc-admin-api scope on"
if ! grep -q '^KEYCLOAK_CLIENT_SECRET=' "$ENVFILE" 2>/dev/null; then
  set_var "$ENVFILE" KEYCLOAK_CLIENT_SECRET "$(kc get "clients/$cid/client-secret" -r $REALM --fields value --format csv --noquotes | tr -d '\r\n')"
  echo "$(basename "$ENVFILE"): KEYCLOAK_CLIENT_SECRET written"
fi

# the owner's sign-in: Tendr's super admin (and, after signing up a business, that business's admin)
if [ -n "${1:-}" ]; then
  email=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]'); name="${2:-Owner}"
  if [ -n "$(kc get users -r $REALM -q email="$email" -q exact=true --fields id --format csv --noquotes)" ]; then echo "sign-in $email: exists"; else
    pw=$(openssl rand -base64 24 | tr -dc 'A-HJ-NP-Za-km-z2-9' | cut -c1-14)
    first=${name%% *}; last=${name#* }; [ "$last" = "$name" ] && last=$first
    kc create users -r $REALM -s username="$email" -s email="$email" -s emailVerified=true -s enabled=true \
      -s firstName="$first" -s lastName="$last" >/dev/null
    printf '%s\n' "$pw" | { read -r p; kc set-password -r $REALM --username "$email" --new-password "$p" --temporary >/dev/null; }
    printf 'Tendr - first sign-in at %s\nemail: %s\ntemporary password: %s\nKeycloak asks for a new password at the first sign-in. Delete this file afterwards.\n' "$APP_URL" "$email" "$pw" > "$TENDR/first-login.txt"
    echo "sign-in $email: created (temporary password in $TENDR/first-login.txt)"
  fi
  # the owner's sign-in is Tendr's super admin (by Keycloak id, never by email: anyone can sign up with any email)
  owner_id=$(kc get users -r $REALM -q email="$email" -q exact=true --fields id --format csv --noquotes | tr -d '\r' | head -1)
  if [ -n "$owner_id" ]; then set_var "$ENVFILE" TENDR_PLATFORM_SUBS "$owner_id"; echo "super admin: $email"; fi
fi
