import pg from 'pg';

// timestamptz → JS Date (default); numeric → number
pg.types.setTypeParser(1700, (v) => (v == null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v == null ? null : Number(v)));

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://tendr@127.0.0.1:5432/tendr', max: 10 });
export const STEP_COUNT = 18;

export const q = async (sql, params = []) => (await pool.query(sql, params)).rows;
export const one = async (sql, params = []) => (await pool.query(sql, params)).rows[0];

/** Run fn(client) in a transaction; client has q/one helpers. */
export async function tx(fn) {
  const c = await pool.connect();
  const h = { q: async (s, p = []) => (await c.query(s, p)).rows, one: async (s, p = []) => (await c.query(s, p)).rows[0] };
  try { await c.query('BEGIN'); const r = await fn(h); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { c.release(); }
}

export async function log(userId, entity, entityId, action, detail = '') {
  await pool.query('INSERT INTO activity (user_id, entity, entity_id, action, detail) VALUES ($1,$2,$3,$4,$5)',
    [userId ?? null, entity, entityId ?? null, action, String(detail).slice(0, 300)]);
}

// Each migration runs once, in order, inside a transaction (recorded in schema_version).
const MIGRATIONS = [
  `CREATE TABLE users (
     id SERIAL PRIMARY KEY,
     sub TEXT UNIQUE,                              -- Keycloak user id; NULL = not linked to a sign-in (sample crew)
     name TEXT NOT NULL,
     email TEXT NOT NULL,
     role TEXT NOT NULL DEFAULT 'agent' CHECK (role IN ('admin','manager','agent','viewer')),
     title TEXT NOT NULL DEFAULT '',
     seed INT NOT NULL DEFAULT 0,
     active BOOLEAN NOT NULL DEFAULT true,
     sample BOOLEAN NOT NULL DEFAULT false,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE UNIQUE INDEX users_email ON users (lower(email));
   CREATE TABLE sessions (
     id TEXT PRIMARY KEY,
     user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id_token TEXT NOT NULL DEFAULT '',
     expires_at TIMESTAMPTZ NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE TABLE teams (id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '');
   CREATE TABLE companies (
     id SERIAL PRIMARY KEY, name TEXT NOT NULL, industry TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
     email TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
     sample BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE TABLE contacts (
     id SERIAL PRIMARY KEY, company_id INT REFERENCES companies(id) ON DELETE SET NULL, name TEXT NOT NULL,
     title TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
     sample BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE TABLE cases (
     id SERIAL PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '',
     company_id INT REFERENCES companies(id) ON DELETE SET NULL, contact_id INT REFERENCES contacts(id) ON DELETE SET NULL,
     status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','working','waiting','resolved')),
     priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
     category TEXT NOT NULL DEFAULT 'other' CHECK (category IN ('billing','integration','access','other')),
     team_id INT REFERENCES teams(id) ON DELETE SET NULL, owner_id INT REFERENCES users(id) ON DELETE SET NULL,
     budget NUMERIC(14,2) NOT NULL DEFAULT 0, sla_hours NUMERIC(6,1) NOT NULL DEFAULT 24, csat INT CHECK (csat BETWEEN 1 AND 5),
     opened_at TIMESTAMPTZ NOT NULL DEFAULT now(), status_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     first_reply_at TIMESTAMPTZ, resolved_at TIMESTAMPTZ, created_by INT REFERENCES users(id) ON DELETE SET NULL,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), sample BOOLEAN NOT NULL DEFAULT false
   );
   CREATE INDEX cases_status ON cases (status);
   CREATE INDEX cases_opened ON cases (opened_at);
   CREATE INDEX cases_resolved ON cases (resolved_at);
   CREATE TABLE case_steps (
     case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE, step_index INT NOT NULL,
     assignee_id INT REFERENCES users(id) ON DELETE SET NULL, done BOOLEAN NOT NULL DEFAULT false, done_at TIMESTAMPTZ,
     PRIMARY KEY (case_id, step_index)
   );
   CREATE TABLE comments (
     id SERIAL PRIMARY KEY, case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
     user_id INT REFERENCES users(id) ON DELETE SET NULL, body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE INDEX comments_case ON comments (case_id);
   CREATE TABLE articles (
     id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'other',
     status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','published')), pinned BOOLEAN NOT NULL DEFAULT false,
     owner_id INT REFERENCES users(id) ON DELETE SET NULL, sample BOOLEAN NOT NULL DEFAULT false, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE TABLE activity (
     id BIGSERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE SET NULL, entity TEXT NOT NULL, entity_id INT,
     action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE INDEX activity_entity ON activity (entity, entity_id);
   CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
];

export async function migrate() {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_version (version INT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const done = new Set((await q('SELECT version FROM schema_version')).map((r) => r.version));
  for (let i = 0; i < MIGRATIONS.length; i++) {
    if (done.has(i + 1)) continue;
    await tx(async (c) => { await c.q(MIGRATIONS[i]); await c.q('INSERT INTO schema_version (version) VALUES ($1)', [i + 1]); });
    console.log(`[tendr] database migration ${i + 1} applied`);
  }
}
