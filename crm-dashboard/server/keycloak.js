// Keycloak sign-in (OpenID Connect authorization code + PKCE, confidential client) and the
// admin calls Tendr uses to manage its people's sign-ins. Browser talks to the PUBLIC issuer;
// the server talks to Keycloak on this Mac (KEYCLOAK_INTERNAL_URL) - same pattern as PoultryBook.
import crypto from 'node:crypto';

const ISSUER = (process.env.KEYCLOAK_ISSUER || 'http://localhost:8182/realms/tendr').replace(/\/$/, '');
const INTERNAL = (process.env.KEYCLOAK_INTERNAL_URL || new URL(ISSUER).origin).replace(/\/$/, '');
const REALM = ISSUER.split('/realms/')[1];
export const CLIENT_ID = process.env.KEYCLOAK_CLIENT_ID || 'tendr-web';
const SECRET = process.env.KEYCLOAK_CLIENT_SECRET || '';
const publicBase = `${ISSUER}/protocol/openid-connect`;
const internalBase = `${INTERNAL}/realms/${REALM}/protocol/openid-connect`;
const adminBase = `${INTERNAL}/admin/realms/${REALM}`;

export const b64url = (b) => Buffer.from(b).toString('base64url');
export const randomId = (n = 32) => crypto.randomBytes(n).toString('base64url');

export function authorizeUrl({ redirectUri, state, nonce, verifier, action }) {
  const u = new URL(`${publicBase}/auth`);
  u.search = new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'code', scope: 'openid email profile', redirect_uri: redirectUri, state, nonce,
    code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
    ...(action ? { kc_action: action } : {}),
  }).toString();
  return u.toString();
}

export function logoutUrl({ idToken, redirectUri }) {
  const u = new URL(`${publicBase}/logout`);
  u.search = new URLSearchParams({ client_id: CLIENT_ID, post_logout_redirect_uri: redirectUri, ...(idToken ? { id_token_hint: idToken } : {}) }).toString();
  return u.toString();
}

async function post(url, form) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Keycloak ${r.status}: ${body.error_description || body.error || 'request failed'}`);
  return body;
}

let jwks = { at: 0, keys: [] };
async function key(kid) {
  if (!jwks.keys.find((k) => k.kid === kid) || Date.now() - jwks.at > 3600e3) {
    const r = await fetch(`${internalBase}/certs`);
    jwks = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const k = jwks.keys.find((x) => x.kid === kid);
  if (!k) throw new Error('Unknown signing key');
  return crypto.createPublicKey({ key: k, format: 'jwk' });
}

/** Verify an ID token's signature (RS256 from the realm's keys) and claims. */
export async function verifyIdToken(token, nonce) {
  const [h, p, s] = token.split('.');
  const header = JSON.parse(Buffer.from(h, 'base64url'));
  const claims = JSON.parse(Buffer.from(p, 'base64url'));
  if (header.alg !== 'RS256') throw new Error('Unexpected token algorithm');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), await key(header.kid), Buffer.from(s, 'base64url'));
  if (!ok) throw new Error('Bad token signature');
  // The public address, or this Mac's own address for the same realm (a token fetched over the back channel)
  if (claims.iss !== ISSUER && claims.iss !== `${INTERNAL}/realms/${REALM}`) throw new Error(`Token issuer ${claims.iss} is not ${ISSUER}`);
  if (![].concat(claims.aud).includes(CLIENT_ID)) throw new Error('Token is for another app');
  if (claims.exp * 1000 < Date.now() - 60e3) throw new Error('Token expired');
  if (claims.nonce !== nonce) throw new Error('Sign-in did not match');
  return claims;
}

export const exchangeCode = ({ code, verifier, redirectUri }) => post(`${internalBase}/token`, {
  grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri, client_id: CLIENT_ID, client_secret: SECRET,
});

// ---- admin API (service account of the same client, role manage-users) ----
let adminTok = { at: 0, token: '' };
async function adminToken() {
  if (Date.now() < adminTok.at) return adminTok.token;
  const t = await post(`${internalBase}/token`, { grant_type: 'client_credentials', client_id: CLIENT_ID, client_secret: SECRET });
  adminTok = { at: Date.now() + (t.expires_in - 30) * 1000, token: t.access_token };
  return t.access_token;
}
async function admin(method, path, body) {
  const r = await fetch(`${adminBase}${path}`, {
    method, headers: { Authorization: `Bearer ${await adminToken()}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 409) { const e = new Error('A sign-in with that email already exists'); e.status = 409; throw e; }
  if (!r.ok) { const e = new Error(`Keycloak admin ${r.status}: ${await r.text().catch(() => '')}`.slice(0, 200)); e.status = 502; throw e; }
  return r;
}
const splitName = (name) => { const [f, ...l] = name.trim().split(/\s+/); return { firstName: f, lastName: l.join(' ') || f }; };

export async function createSignIn({ name, email, password }) {
  const r = await admin('POST', '/users', {
    username: email, email, enabled: true, emailVerified: true, ...splitName(name),
    credentials: [{ type: 'password', value: password, temporary: true }],
  });
  return r.headers.get('location').split('/').pop();
}
export async function findSignIn(email) {
  const r = await admin('GET', `/users?email=${encodeURIComponent(email)}&exact=true`);
  return (await r.json())[0]?.id || null;
}
export const updateSignIn = (sub, { name, enabled }) => admin('PUT', `/users/${sub}`, { ...(name ? splitName(name) : {}), ...(enabled !== undefined ? { enabled } : {}) });
export const resetPassword = (sub, password) => admin('PUT', `/users/${sub}/reset-password`, { type: 'password', value: password, temporary: true });
export const signOutEverywhere = (sub) => admin('POST', `/users/${sub}/logout`);
export const keycloakConfigured = () => !!SECRET;
export const accountUrl = () => `${ISSUER}/account`;
