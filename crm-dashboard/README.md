# Tendr — support CRM

A support-desk CRM. The screens use React, Vite and GSAP, and a Node/Express server saves everything in PostgreSQL. Sign-in goes through Keycloak.
Live at **https://tendr.sohelchicken.in**. It is hosted on the Mac mini next to PoultryBook; see [deploy/README.md](deploy/README.md).

## What it does
- **Cases**: a kanban board (New → Working → Waiting on client → Resolved).
  - Drag a card between columns, or use the card's `···` menu: open, move on, reopen, edit, delete.
  - Add a case with `+` or the `n` key.
  - The "Late" filter shows cases past their reply-within time.
  - Also on the page: the top-drivers donut (30 or 90 days), health gauges (inside SLA, first reply, satisfaction), and export to CSV or print.
- **Journeys**: the steps of one case, grouped as Intake → Diagnosis → Resolution → Follow-up.
  - Drag a teammate onto a step to assign it, and tick steps done. Both are saved.
  - Change the status, priority and client satisfaction.
  - Notes & replies on the case (the first one counts as the first reply), and the full history of the case.
- **Clients**: companies with their contacts (phone and email links) and cases. Add, edit and delete, plus CSV export.
- **Knowledge**: articles with draft, review and published states. Search, pin, read, add, edit and delete.
- **Insights**: KPIs and an opened-vs-resolved chart over 14 or 30 days, worked out on the server in India time. Also workload by person and cases by team.
- **Settings**:
  - Your profile, avatar and password.
  - **People** (admin): add someone with a temporary password (a Keycloak sign-in), change their role, reset their password, switch them off.
  - **Teams**.
  - **Data**: CSV exports, and removing or adding the sample data.
  - **Activity**: a log of who changed what.
- Search with `/`, a bell for late cases and recent activity, light and dark themes, and phone layouts.

Roles: **viewer** (read only) < **agent** (create and edit) < **manager** (also delete) < **admin** (also people, teams and sample data).
The first person to sign in becomes admin.

## Motion
GSAP: staggered page reveals, Flip when a card moves column, a gliding pill highlight, count-ups, charts that draw themselves, connectors that draw in, avatar pops, modals and menus that spring open, and the sign-in orbs.
When the visitor's system asks for reduced motion, the animations are reduced.

## Code
```
server/index.js     Express: /auth (Keycloak code flow + PKCE), /api (cases, steps, comments, clients, contacts,
                    articles, teams, users, reports, activity, CSV export), serves dist/
server/keycloak.js  OIDC + Keycloak admin API (users and passwords)
server/db.js        PostgreSQL pool and migrations
server/seed.js      sample data (marked as sample, removable in Settings > Data)
src/                React screens (store.jsx talks to /api)
deploy/             Mac mini hosting (PoultryBook pattern)
```

## Run locally
You need PostgreSQL and a Keycloak realm (`deploy/setup-keycloak.sh` can make one).
```bash
npm install && npm run build
DATABASE_URL=postgres://tendr:pw@127.0.0.1:5432/tendr APP_URL=http://localhost:5190 \
KEYCLOAK_ISSUER=http://localhost:8181/realms/tendr KEYCLOAK_CLIENT_SECRET=... npm start
```
`npm run dev` serves the screens alone on :5173 (without the API).

All sample names and data are fictional.
