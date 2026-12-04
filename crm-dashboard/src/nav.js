// Full-page links (sign-in, sign-out, CSV downloads). In the preview build there is no server behind
// them, so they explain what the live site does instead of leaving the page.
export const PREVIEW = import.meta.env.VITE_PREVIEW === '1';
const note = (msg) => window.dispatchEvent(new CustomEvent('tendr:notify', { detail: msg }));

export async function previewLink(url) {
  if (url.startsWith('/api/export/')) {
    const what = url.split('/').pop().replace('.csv', '');
    const { exportCsv } = await import('./preview/mock.js');
    const rows = exportCsv(what).split('\r\n').length - 1;
    return note(`Preview: ${rows} rows ready. The live site downloads them as a CSV file.`);
  }
  if (url.startsWith('/auth/logout')) return note('Preview: on the live site this signs you out.');
  if (url.includes('action=password')) return note('Preview: on the live site this opens Keycloak to change your password.');
  return note('Preview: on the live site this opens the Keycloak sign-in.');
}

export function goTo(url) { if (PREVIEW) return previewLink(url); window.location.href = url; }

if (PREVIEW) {
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="/api/"], a[href^="/auth/"]');
    if (!a) return;
    e.preventDefault(); previewLink(a.getAttribute('href'));
  }, true);
}
