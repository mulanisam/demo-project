import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';

// timestamptz → JS Date (default); numeric and bigint → number; date → 'YYYY-MM-DD'
pg.types.setTypeParser(1700, (v) => (v == null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v == null ? null : Number(v)));
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://tendr@127.0.0.1:5432/tendr', max: Number(process.env.PG_POOL_SIZE || 10),
  statement_timeout: 15000, idle_in_transaction_session_timeout: 30000 });
export const STEP_COUNT = 18;

// Every business's rows carry tenant_id and the database itself only shows a connection the rows of
// the business it works for (row-level security, FORCEd so it holds for the table owner too):
//   withTenant(id, fn)  fn's queries see that business only
//   withPlatform(fn)    the platform's own work (sign-in lookup, super admin console, renewals): all businesses
// Outside both, business tables show nothing.
const als = new AsyncLocalStorage();
const h = (c) => ({ q: async (s, p = []) => (await c.query(s, p)).rows, one: async (s, p = []) => (await c.query(s, p)).rows[0] });

async function scoped(tenant, platform, fn) {
  const c = await pool.connect();
  try {
    await c.query("SELECT set_config('app.tenant_id', $1, false), set_config('app.platform', $2, false)", [tenant == null ? '' : String(tenant), platform ? 'on' : '']);
    return await als.run({ c, tenant }, fn);
  } finally {
    await c.query("SELECT set_config('app.tenant_id', '', false), set_config('app.platform', '', false)").catch(() => {});
    c.release();
  }
}
export const withTenant = (tenant, fn) => scoped(tenant, false, fn);
export const withPlatform = (fn) => scoped(null, true, fn);
export const currentTenant = () => als.getStore()?.tenant ?? null;

const run = (sql, params) => { const st = als.getStore(); return (st ? st.c : pool).query(sql, params); };
export const q = async (sql, params = []) => (await run(sql, params)).rows;
export const one = async (sql, params = []) => (await run(sql, params)).rows[0];

/** Run fn(client) in a transaction on the current scope's connection (or a fresh one); client has q/one helpers. */
export async function tx(fn) {
  const st = als.getStore();
  const c = st ? st.c : await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(h(c)); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { if (!st) c.release(); }
}

export async function log(userId, entity, entityId, action, detail = '') {
  await run('INSERT INTO activity (user_id, entity, entity_id, action, detail) VALUES ($1,$2,$3,$4,$5)',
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

  // ---- 2: many businesses (SaaS), plans, subscriptions, UPI payments, invoices ----
  `CREATE TABLE tenants (
     id SERIAL PRIMARY KEY, name TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'TRIAL' CHECK (status IN ('TRIAL','ACTIVE','PAST_DUE','READ_ONLY','CLOSED')),
     phone TEXT NOT NULL DEFAULT '', onboarding JSONB NOT NULL DEFAULT '{}', created_by_sub TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE FUNCTION current_tenant() RETURNS int LANGUAGE sql STABLE AS $f$ SELECT nullif(current_setting('app.tenant_id', true), '')::int $f$;
   CREATE FUNCTION is_platform() RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT coalesce(current_setting('app.platform', true), '') = 'on' $f$;

   -- what was here before becomes the first business
   INSERT INTO tenants (name, status) SELECT 'My business', 'ACTIVE' WHERE EXISTS (SELECT 1 FROM users);

   DO $d$ DECLARE t text; BEGIN
     FOREACH t IN ARRAY ARRAY['users','teams','companies','contacts','cases','case_steps','comments','articles','activity','meta'] LOOP
       EXECUTE format('ALTER TABLE %I ADD COLUMN tenant_id INT REFERENCES tenants(id) ON DELETE CASCADE', t);
       EXECUTE format('UPDATE %I SET tenant_id = (SELECT min(id) FROM tenants)', t);
       EXECUTE format('DELETE FROM %I WHERE tenant_id IS NULL', t);
       EXECUTE format('ALTER TABLE %I ALTER COLUMN tenant_id SET NOT NULL, ALTER COLUMN tenant_id SET DEFAULT current_tenant()', t);
     END LOOP;
   END $d$;

   -- names and emails are unique within a business, not across Tendr
   DROP INDEX users_email; CREATE UNIQUE INDEX users_email ON users (tenant_id, lower(email));
   ALTER TABLE teams DROP CONSTRAINT teams_name_key; ALTER TABLE teams ADD UNIQUE (tenant_id, name);
   ALTER TABLE meta DROP CONSTRAINT meta_pkey; ALTER TABLE meta ADD PRIMARY KEY (tenant_id, key);
   CREATE INDEX cases_tenant ON cases (tenant_id, status); CREATE INDEX activity_tenant ON activity (tenant_id, id);

   -- links between records only within one business (the database refuses a link to another business's record)
   ALTER TABLE users ADD UNIQUE (tenant_id, id); ALTER TABLE teams ADD UNIQUE (tenant_id, id); ALTER TABLE companies ADD UNIQUE (tenant_id, id);
   ALTER TABLE contacts ADD UNIQUE (tenant_id, id); ALTER TABLE cases ADD UNIQUE (tenant_id, id);
   ALTER TABLE contacts DROP CONSTRAINT contacts_company_id_fkey,
     ADD FOREIGN KEY (tenant_id, company_id) REFERENCES companies (tenant_id, id) ON DELETE SET NULL (company_id);
   ALTER TABLE cases DROP CONSTRAINT cases_company_id_fkey, DROP CONSTRAINT cases_contact_id_fkey, DROP CONSTRAINT cases_team_id_fkey,
     DROP CONSTRAINT cases_owner_id_fkey, DROP CONSTRAINT cases_created_by_fkey,
     ADD FOREIGN KEY (tenant_id, company_id) REFERENCES companies (tenant_id, id) ON DELETE SET NULL (company_id),
     ADD FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts (tenant_id, id) ON DELETE SET NULL (contact_id),
     ADD FOREIGN KEY (tenant_id, team_id) REFERENCES teams (tenant_id, id) ON DELETE SET NULL (team_id),
     ADD FOREIGN KEY (tenant_id, owner_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (owner_id),
     ADD FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id) ON DELETE SET NULL (created_by);
   ALTER TABLE case_steps DROP CONSTRAINT case_steps_case_id_fkey, DROP CONSTRAINT case_steps_assignee_id_fkey,
     ADD FOREIGN KEY (tenant_id, case_id) REFERENCES cases (tenant_id, id) ON DELETE CASCADE,
     ADD FOREIGN KEY (tenant_id, assignee_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (assignee_id);
   ALTER TABLE comments DROP CONSTRAINT comments_case_id_fkey, DROP CONSTRAINT comments_user_id_fkey,
     ADD FOREIGN KEY (tenant_id, case_id) REFERENCES cases (tenant_id, id) ON DELETE CASCADE,
     ADD FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (user_id);
   ALTER TABLE articles DROP CONSTRAINT articles_owner_id_fkey,
     ADD FOREIGN KEY (tenant_id, owner_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (owner_id);
   ALTER TABLE activity DROP CONSTRAINT activity_user_id_fkey,
     ADD FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (user_id);

   -- a sign-in that has not made its business yet has a session without a user
   ALTER TABLE sessions ALTER COLUMN user_id DROP NOT NULL;
   ALTER TABLE sessions ADD COLUMN sub TEXT, ADD COLUMN email TEXT, ADD COLUMN name TEXT;

   CREATE TABLE plans (
     code TEXT PRIMARY KEY CHECK (code ~ '^[A-Z][A-Z_]{1,30}$'), name TEXT NOT NULL, blurb TEXT NOT NULL DEFAULT '',
     monthly BIGINT CHECK (monthly > 0), quarterly BIGINT CHECK (quarterly > 0), yearly BIGINT CHECK (yearly > 0),  -- paise, before GST
     limits JSONB NOT NULL DEFAULT '{}', features TEXT[] NOT NULL DEFAULT '{}', active BOOLEAN NOT NULL DEFAULT true, sort_order INT NOT NULL DEFAULT 0
   );
   INSERT INTO plans (code, name, blurb, monthly, quarterly, yearly, limits, features, sort_order) VALUES
     ('STARTER', 'Starter', 'For a small desk getting organised', 49900, 139900, 499900, '{"users": 3, "clients": 200}', '{}', 1),
     ('GROWTH', 'Growth', 'For a growing support team', 129900, 359900, 1299900, '{"users": 10, "clients": 2000}', '{EXPORT}', 2),
     ('PRO', 'Pro', 'For larger teams and many clients', 299900, 839900, 2999900, '{"users": 50}', '{EXPORT}', 3);

   CREATE TABLE subscriptions (
     tenant_id INT PRIMARY KEY DEFAULT current_tenant() REFERENCES tenants(id) ON DELETE CASCADE,
     plan_code TEXT NOT NULL REFERENCES plans(code), period TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (period IN ('MONTHLY','QUARTERLY','YEARLY')),
     trial_ends_on DATE, paid_until DATE, grace_until DATE, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   -- pay by UPI: OPEN (made) -> SUBMITTED (business gave its UTR) -> CONFIRMED (seen in the bank, invoice made) | REJECTED | EXPIRED | CANCELLED
   CREATE TABLE payments (
     id SERIAL PRIMARY KEY, tenant_id INT NOT NULL DEFAULT current_tenant() REFERENCES tenants(id) ON DELETE CASCADE,
     reference TEXT NOT NULL UNIQUE, plan_code TEXT NOT NULL REFERENCES plans(code), period TEXT NOT NULL CHECK (period IN ('MONTHLY','QUARTERLY','YEARLY')),
     amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
     status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SUBMITTED','CONFIRMED','REJECTED','EXPIRED','CANCELLED')),
     utr TEXT CHECK (utr IS NULL OR utr ~ '^[0-9]{12}$'), created_by INT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     submitted_at TIMESTAMPTZ, decided_at TIMESTAMPTZ, reason TEXT, invoice TEXT
   );
   CREATE UNIQUE INDEX payments_utr ON payments (utr) WHERE utr IS NOT NULL AND status IN ('SUBMITTED','CONFIRMED');
   CREATE TABLE invoice_counter (financial_year TEXT PRIMARY KEY, last_number INT NOT NULL DEFAULT 0);
   CREATE TABLE invoices (
     id SERIAL PRIMARY KEY, tenant_id INT NOT NULL DEFAULT current_tenant() REFERENCES tenants(id) ON DELETE CASCADE,
     number TEXT NOT NULL UNIQUE, invoice_date DATE NOT NULL, plan_code TEXT NOT NULL, period TEXT NOT NULL,
     amount BIGINT NOT NULL, gst BIGINT NOT NULL, total BIGINT NOT NULL, paid_from DATE NOT NULL, paid_until DATE NOT NULL,
     payment_ref TEXT, business_name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   INSERT INTO subscriptions (tenant_id, plan_code, paid_until) SELECT id, 'PRO', current_date + 3650 FROM tenants;

   -- the rule that keeps businesses apart
   DO $d$ DECLARE t text; BEGIN
     FOREACH t IN ARRAY ARRAY['users','teams','companies','contacts','cases','case_steps','comments','articles','activity','meta','subscriptions','payments','invoices'] LOOP
       EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY', t);
       EXECUTE format('CREATE POLICY own_business ON %I USING (tenant_id = current_tenant() OR is_platform()) WITH CHECK (tenant_id = current_tenant() OR is_platform())', t);
     END LOOP;
   END $d$;
   ALTER TABLE tenants ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
   CREATE POLICY own_business ON tenants USING (id = current_tenant() OR is_platform()) WITH CHECK (id = current_tenant() OR is_platform());`,

  // ---- 3: leads, the all-channel inbox, connected channels (WhatsApp first) ----
  `CREATE TABLE leads (
     id SERIAL PRIMARY KEY, tenant_id INT NOT NULL DEFAULT current_tenant() REFERENCES tenants(id) ON DELETE CASCADE,
     name TEXT NOT NULL, phone TEXT CHECK (phone IS NULL OR phone ~ '^[0-9]{8,15}$'), email TEXT NOT NULL DEFAULT '', company TEXT NOT NULL DEFAULT '',
     source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL','WHATSAPP','CALL','SMS','EMAIL','INSTAGRAM','FACEBOOK','WEB','IMPORT')),
     source_detail TEXT NOT NULL DEFAULT '',
     stage TEXT NOT NULL DEFAULT 'NEW' CHECK (stage IN ('NEW','CONTACTED','QUALIFIED','QUOTE','WON','LOST')),
     value BIGINT CHECK (value >= 0), owner_id INT, created_by INT, company_id INT, contact_id INT,
     next_at TIMESTAMPTZ, next_note TEXT NOT NULL DEFAULT '', lost_reason TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
     unread INT NOT NULL DEFAULT 0, last_message_at TIMESTAMPTZ, last_inbound_at TIMESTAMPTZ, last_preview TEXT NOT NULL DEFAULT '', last_channel TEXT,
     sample BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     stage_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (tenant_id, id),
     FOREIGN KEY (tenant_id, owner_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (owner_id),
     FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id) ON DELETE SET NULL (created_by),
     FOREIGN KEY (tenant_id, company_id) REFERENCES companies (tenant_id, id) ON DELETE SET NULL (company_id),
     FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts (tenant_id, id) ON DELETE SET NULL (contact_id)
   );
   CREATE UNIQUE INDEX leads_phone ON leads (tenant_id, phone) WHERE phone IS NOT NULL;
   CREATE INDEX leads_email ON leads (tenant_id, lower(email)) WHERE email <> '';
   CREATE INDEX leads_stage ON leads (tenant_id, stage, updated_at DESC);
   CREATE INDEX leads_inbox ON leads (tenant_id, last_message_at DESC) WHERE last_message_at IS NOT NULL;
   CREATE INDEX leads_next ON leads (tenant_id, next_at) WHERE next_at IS NOT NULL;

   CREATE TABLE messages (
     id BIGSERIAL PRIMARY KEY, tenant_id INT NOT NULL DEFAULT current_tenant() REFERENCES tenants(id) ON DELETE CASCADE,
     lead_id INT NOT NULL, channel TEXT NOT NULL CHECK (channel IN ('WHATSAPP','CALL','SMS','EMAIL','INSTAGRAM','FACEBOOK','WEB','NOTE')),
     direction TEXT NOT NULL CHECK (direction IN ('IN','OUT','NOTE')), kind TEXT NOT NULL DEFAULT 'text', body TEXT NOT NULL DEFAULT '',
     external_id TEXT, status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','queued','sent','delivered','read','failed','logged')),
     error TEXT, user_id INT, meta JSONB NOT NULL DEFAULT '{}', sample BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     FOREIGN KEY (tenant_id, lead_id) REFERENCES leads (tenant_id, id) ON DELETE CASCADE,
     FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (user_id)
   );
   CREATE UNIQUE INDEX messages_external ON messages (tenant_id, channel, external_id) WHERE external_id IS NOT NULL;
   CREATE INDEX messages_lead ON messages (tenant_id, lead_id, id);

   -- a business's own connected accounts; secrets are sealed (AES-GCM) before they are stored
   CREATE TABLE channels (
     id SERIAL PRIMARY KEY, tenant_id INT NOT NULL DEFAULT current_tenant() REFERENCES tenants(id) ON DELETE CASCADE,
     kind TEXT NOT NULL CHECK (kind IN ('WHATSAPP')), hook_key TEXT NOT NULL UNIQUE, verify_token TEXT NOT NULL,
     account JSONB NOT NULL DEFAULT '{}', secrets TEXT,
     status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONNECTED','ERROR','OFF')),
     last_event_at TIMESTAMPTZ, last_error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (tenant_id, kind)
   );

   DO $d$ DECLARE t text; BEGIN
     FOREACH t IN ARRAY ARRAY['leads','messages','channels'] LOOP
       EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY', t);
       EXECUTE format('CREATE POLICY own_business ON %I USING (tenant_id = current_tenant() OR is_platform()) WITH CHECK (tenant_id = current_tenant() OR is_platform())', t);
     END LOOP;
   END $d$;`,
];

/**
 * Applies new migrations, as the database OWNER (MIGRATE_DATABASE_URL) when given - the running app then
 * logs in as a role that owns nothing, cannot change tables or rules, and cannot skip row security
 * (PoultryBook's two roles). Without it, DATABASE_URL does both (fine for one developer's database).
 */
export async function migrate() {
  const ownerUrl = process.env.MIGRATE_DATABASE_URL;
  const c = new pg.Client({ connectionString: ownerUrl || process.env.DATABASE_URL || 'postgres://tendr@127.0.0.1:5432/tendr' });
  await c.connect();
  try {
    await c.query("SELECT set_config('app.platform', 'on', false)");
    await c.query('CREATE TABLE IF NOT EXISTS schema_version (version INT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
    await c.query("SELECT pg_advisory_lock(424242)"); // one migrator at a time
    const done = new Set((await c.query('SELECT version FROM schema_version')).rows.map((r) => r.version));
    for (let i = 0; i < MIGRATIONS.length; i++) {
      if (done.has(i + 1)) continue;
      try { await c.query('BEGIN'); await c.query(MIGRATIONS[i]); await c.query('INSERT INTO schema_version (version) VALUES ($1)', [i + 1]); await c.query('COMMIT'); }
      catch (e) { await c.query('ROLLBACK'); throw e; }
      console.log(`[tendr] database migration ${i + 1} applied`);
    }
    if (ownerUrl) {
      const app = c.escapeIdentifier(decodeURIComponent(new URL(process.env.DATABASE_URL).username));
      await c.query(`GRANT USAGE ON SCHEMA public TO ${app};
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${app};
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${app};
        REVOKE INSERT, UPDATE, DELETE ON schema_version FROM ${app};`);
    }
    await c.query("SELECT pg_advisory_unlock(424242)");
  } finally { await c.end(); }
}
