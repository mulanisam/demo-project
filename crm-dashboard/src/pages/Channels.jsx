import { useEffect, useState } from 'react';
import { Field, Confirm, timeAgo } from '../components/ui.jsx';
import { api } from '../store.jsx';
import { CHANNELS } from './leadsCommon.jsx';

const say = (msg) => window.dispatchEvent(new CustomEvent('tendr:notify', { detail: msg }));

const LATER = [
  ['INSTAGRAM', 'Instagram DMs become leads, replies from the inbox.'],
  ['FACEBOOK', 'Messenger chats and Lead Ads forms land as leads.'],
  ['EMAIL', 'Forward a mailbox; emails thread onto the lead.'],
  ['SMS', 'Send and receive SMS through an Indian SMS provider.'],
  ['CALL', 'Missed calls and call recordings from your cloud phone number.'],
];

/** Settings › Channels: connect the business's own WhatsApp Business number (Meta Cloud API). */
export default function Channels() {
  const [ch, setCh] = useState(undefined);
  const [form, setForm] = useState({ phone_number_id: '', waba_id: '', token: '', app_secret: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [off, setOff] = useState(false);

  useEffect(() => {
    api('GET', '/api/channels').then((r) => {
      const w = r.channels.find((c) => c.kind === 'WHATSAPP') || null;
      setCh(w); if (w) setForm((f) => ({ ...f, phone_number_id: w.phone_number_id, waba_id: w.waba_id }));
    }).catch((e) => setErr(e.message));
  }, []);

  const start = async () => { setBusy(true); setErr(''); try { setCh((await api('POST', '/api/channels/whatsapp')).channel); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api('PUT', '/api/channels/whatsapp', form); setCh(r.channel); setForm((f) => ({ ...f, token: '', app_secret: '' }));
      say(r.channel.status === 'CONNECTED' ? 'WhatsApp connected' : 'Saved, but WhatsApp did not accept the details');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const copy = (v, what) => { navigator.clipboard?.writeText(v).then(() => say(`${what} copied`), () => {}); };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="channels">
      <section className="panel reveal settings-panel wa-card">
        <div className="panel-head">
          <div>
            <h2><span className="ch-dot" style={{ background: CHANNELS.WHATSAPP.color }} />WhatsApp Business</h2>
            <p className="sub">Messages to your business number become leads in the Inbox, shared round-robin across your team.</p>
          </div>
          {ch && <span className={`chip st-${ch.status.toLowerCase()}`}>{{ CONNECTED: 'Connected', PENDING: 'Not finished', ERROR: 'Not working', OFF: 'Off' }[ch.status]}</span>}
        </div>

        {ch === undefined && !err && <span className="spinner" aria-label="Loading" />}
        {ch === null && (
          <div className="wa-start">
            <ol className="steps">
              <li>Have a <b>WhatsApp Business Platform</b> number in Meta Business Manager (a number not used in the WhatsApp app).</li>
              <li>Tendr gives you a webhook address to paste into your Meta app.</li>
              <li>Paste your phone number ID, a permanent access token and the app secret here.</li>
            </ol>
            <button className="btn-dark" disabled={busy} onClick={start}>{busy ? 'Starting…' : 'Start WhatsApp set-up'}</button>
          </div>
        )}

        {ch && (
          <>
            {ch.status === 'CONNECTED' && (
              <dl className="facts">
                <div><dt>Number</dt><dd>{ch.display_phone || ch.phone_number_id}</dd></div>
                <div><dt>Name on WhatsApp</dt><dd>{ch.verified_name || '—'}</dd></div>
                <div><dt>Last message from Meta</dt><dd>{ch.last_event_at ? timeAgo(ch.last_event_at) : 'Nothing yet: send a test message to your number'}</dd></div>
              </dl>
            )}
            {ch.status === 'ERROR' && ch.last_error && <p className="form-err" role="alert">WhatsApp said: {ch.last_error.replace(/^WhatsApp said: /, '')}</p>}

            <h3 className="sub-h">1 · In your Meta app › WhatsApp › Configuration</h3>
            <div className="copy-row"><span>Callback URL</span><code>{ch.webhook_url}</code><button type="button" className="btn-ghost sm" onClick={() => copy(ch.webhook_url, 'Callback URL')}>Copy</button></div>
            <div className="copy-row"><span>Verify token</span><code>{ch.verify_token}</code><button type="button" className="btn-ghost sm" onClick={() => copy(ch.verify_token, 'Verify token')}>Copy</button></div>
            <p className="sub">Then subscribe the webhook to the <b>messages</b> field.</p>

            <h3 className="sub-h">2 · Your number's details</h3>
            <form className="form" onSubmit={save}>
              <div className="form-grid">
                <Field label="Phone number ID" hint="WhatsApp Manager › API setup"><input value={form.phone_number_id} onChange={set('phone_number_id')} inputMode="numeric" required /></Field>
                <Field label="WhatsApp Business account ID" hint="Needed to list your message templates"><input value={form.waba_id} onChange={set('waba_id')} inputMode="numeric" /></Field>
                <Field label="Permanent access token" hint={ch.has_token ? 'Saved. Leave blank to keep it.' : 'From a System User with whatsapp_business_messaging'}>
                  <input type="password" autoComplete="off" value={form.token} onChange={set('token')} placeholder={ch.has_token ? '••••••••' : ''} required={!ch.has_token} /></Field>
                <Field label="App secret" hint={ch.has_app_secret ? 'Saved. Leave blank to keep it.' : 'Meta app › Settings › Basic. Used to check messages really come from Meta.'}>
                  <input type="password" autoComplete="off" value={form.app_secret} onChange={set('app_secret')} placeholder={ch.has_app_secret ? '••••••••' : ''} required={!ch.has_app_secret} /></Field>
              </div>
              {err && <p className="form-err" role="alert">{err}</p>}
              <div className="modal-actions">
                <button type="button" className="btn-ghost danger" onClick={() => setOff(true)}>Disconnect</button>
                <span style={{ flex: 1 }} />
                <button className="btn-dark" disabled={busy}>{busy ? 'Checking with WhatsApp…' : ch.status === 'CONNECTED' ? 'Save and re-check' : 'Save and connect'}</button>
              </div>
            </form>
            <p className="sub small-print">Keys are stored encrypted and only used to talk to WhatsApp for your business. Meta charges per conversation outside the 24-hour reply window; that bill comes from Meta, not Tendr.</p>
          </>
        )}
        {ch === null && err && <p className="form-err" role="alert">{err}</p>}
      </section>

      <section className="panel reveal settings-panel">
        <h2>Coming next</h2>
        <p className="sub">These channels will drop leads into the same Inbox.</p>
        <div className="later">
          {LATER.map(([k, d]) => (
            <div key={k} className="later-card"><span className="ch-dot" style={{ background: CHANNELS[k].color }} /><b>{CHANNELS[k].label}</b><small>{d}</small><span className="chip">Soon</span></div>
          ))}
        </div>
        <p className="sub" style={{ marginTop: 14 }}>Until then, log calls, emails and SMS by hand from any conversation in the Inbox.</p>
      </section>

      {off && <Confirm title="Disconnect WhatsApp?" body="New WhatsApp messages stop arriving in Tendr. Conversations already here stay." danger="Disconnect" onClose={() => setOff(false)}
        onYes={async () => { try { await api('DELETE', '/api/channels/whatsapp'); setCh(null); setForm({ phone_number_id: '', waba_id: '', token: '', app_secret: '' }); say('WhatsApp disconnected'); } catch (e) { setErr(e.message); } }} />}
    </div>
  );
}
