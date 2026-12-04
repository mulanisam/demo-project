# Tendr on the Mac mini — tendr.sohelchicken.in

Tendr runs the way PoultryBook PROD runs on this Mac: its own folder, a keeper, its own Cloudflare tunnel and nightly sealed backups. It reuses PoultryBook's Docker **postgres** and PROD **Keycloak** instead of adding new containers.

| Piece | Where |
|---|---|
| Screens + API | node `server/index.js` on `127.0.0.1:5190`, code in `~/Tendr/app/crm-dashboard` |
| Settings | `~/Tendr/tendr.env` (mode 600, never in git) |
| Database | `tendr` (role `tendr`) in PoultryBook's postgres `127.0.0.1:5432` |
| Sign-in | realm `tendr` on `keycloak-prod` :8181. Its public pages are **https://poultrybook-login.sohelchicken.in/realms/tendr** (PROD Keycloak's fixed hostname, which already goes through the `poultrybook-prod` tunnel) |
| Internet | Cloudflare tunnel **tendr**: `tendr.sohelchicken.in → localhost:5190`, LaunchDaemon `in.tendr.tunnel` |
| Keeper | LaunchAgent `in.tendr.app`: `tendr.sh start` at login and every 5 minutes |
| Backups | LaunchAgent `in.tendr.backup` at 02:47. `tendr` is dumped and sealed with PoultryBook's recovery engine and key. Copies are kept 30 days in `~/Tendr/backups` and in the same Google Drive remote, under `/Tendr`. Tendr's sign-ins live in `keycloak_prod`, which PoultryBook's backup already covers. |
| Logs | `~/Tendr/logs/` (`tendr.log`, `keeper.log`, `backup.log`, `tunnel.log`, `build.log`) |

Tendr never starts, stops or recreates PoultryBook's containers. It doesn't touch PoultryBook's tunnels or the shop's `scc` tunnel either.

## Install (one time, on the Mac, as samir)
```bash
curl -fsSL https://raw.githubusercontent.com/mulanisam/demo-project/ccr-bcc5e986-vat6kc/crm-dashboard/deploy/install-mac.sh -o /tmp/tendr-install.sh
bash /tmp/tendr-install.sh you@example.com "Your Name"
```
The script checks that PoultryBook's postgres and keycloak-prod are running. Then it:
1. clones the code
2. creates the database, the settings, and the Keycloak realm and client, with your sign-in and a temporary password in `~/Tendr/first-login.txt`
3. builds, starts the keeper and the nightly backup, and starts Tendr
4. creates the tunnel `tendr` and writes its config

It is safe to run again.

### Owner steps (these change things on the public internet)
```bash
~/.local/bin/cloudflared tunnel route dns tendr tendr.sohelchicken.in
sudo cp ~/Tendr/cloudflared/in.tendr.tunnel.plist /Library/LaunchDaemons/
sudo launchctl bootstrap system /Library/LaunchDaemons/in.tendr.tunnel.plist
```
Then open https://tendr.sohelchicken.in. Sign in with the details in `~/Tendr/first-login.txt`; Keycloak asks for a new password. Then delete that file.

## Every day
```bash
~/Tendr/bin/tendr.sh status     # app, database, sign-in, tunnel, keeper, latest backup, version
~/Tendr/bin/tendr.sh restart
~/Tendr/bin/tendr.sh logs
~/Tendr/bin/tendr.sh backup     # a backup now
~/Tendr/bin/tendr.sh update     # pull, build, restart; goes back to the last version if the new one does not start
```
- **Before real use:** Settings → Data → *Remove sample data*. Your own records stay. To start empty on a new install, set `TENDR_SAMPLE_DATA=false` in `tendr.env` first.
- **People:** Settings → People → *Person* gives someone a sign-in with a temporary password and a role.
- **Restore** (to the same database):
  ```bash
  python3 ~/PoultryBook/infra/ops/pb-recovery.py open --input ~/Tendr/backups/tendr-YYYYMMDD-HHMM.sql.gz.pbb --output /tmp/t.sql.gz < ~/PoultryBook/secrets/backup-password
  ~/Tendr/bin/tendr.sh stop
  gunzip -c /tmp/t.sql.gz | (cd ~/PoultryBook/infra && docker compose exec -T postgres psql -U poultrybook_owner tendr)
  ~/Tendr/bin/tendr.sh start; rm /tmp/t.sql.gz
  ```

## Check
- `curl -s https://tendr.sohelchicken.in/api/health` should return `{"ok":true}`.
- `curl -s -o /dev/null -w '%{http_code}' https://tendr.sohelchicken.in/api/me` should return 401 when signed out.
- If sign-in says the **redirect URI is not valid**, run `~/Tendr/app/crm-dashboard/deploy/setup-keycloak.sh` again. It resets the client's addresses from `APP_URL`.
