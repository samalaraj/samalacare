'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

// The SamalaCare support desk: every alert from every family in one list, newest and open first.
// Only people listed in DESK_USERS on the server can see it. Checks for new alerts every 10 seconds
// and plays a sound when one arrives.

interface Alert {
  id: string; kind: string; text: string; lat: number | null; lng: number | null; status: string; note: string | null;
  created_at: string; seen_at: string | null; closed_at: string | null; seen_by_name: string | null; ram_name: string | null;
  last: { lat: number; lng: number; at: string; place: string | null } | null;
  call: Array<{ name: string; relation: string | null; phone: string }>;
}

const KEY = 'samalacare.desk';
const base = () => process.env.NEXT_PUBLIC_SERVER_URL || '';
const css = {
  page: { fontFamily: 'AtkinsonHyperlegible, system-ui, sans-serif', color: '#22313F', background: '#F5F8FB', minHeight: '100vh', padding: 16 } as React.CSSProperties,
  box: { background: '#fff', border: '1px solid #DCE5EE', borderRadius: 16, padding: 14, margin: '10px 0' } as React.CSSProperties,
  btn: { background: '#3A6788', color: '#fff', border: 0, borderRadius: 12, padding: '10px 16px', fontSize: 16, fontWeight: 700, cursor: 'pointer', marginRight: 8 } as React.CSSProperties,
  ghost: { background: '#fff', color: '#3A6788', border: '1px solid #DCE5EE', borderRadius: 12, padding: '10px 16px', fontSize: 16, cursor: 'pointer', marginRight: 8 } as React.CSSProperties,
  input: { fontSize: 18, padding: 10, borderRadius: 12, border: '1px solid #DCE5EE', width: '100%', boxSizing: 'border-box' } as React.CSSProperties,
};

async function call<T>(path: string, token: string | null, body?: unknown): Promise<T> {
  const res = await fetch(base() + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? 'Something went wrong.');
  return j as T;
}

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`;
};
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function SignIn({ onToken }: { onToken: (t: string) => void }) {
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kind = value.includes('@') ? 'email' : 'mobile';
  return (
    <div style={css.box}>
      <h2>Support desk: log in</h2>
      {!sent ? (
        <>
          <p>Your mobile number or email (it must be on the desk list).</p>
          <input style={css.input} value={value} onChange={(e) => setValue(e.target.value)} data-testid="desk-value" />
          <p><button style={css.btn} data-testid="desk-send" onClick={async () => {
            setError(null);
            try { const r = await call<{ sent_to: string; demo_code?: string }>('/api/auth/start', null, { kind, value }); setSent(r.demo_code ? `${r.sent_to} (demo code ${r.demo_code})` : r.sent_to); }
            catch (e) { setError((e as Error).message); }
          }}>Send me a code</button></p>
        </>
      ) : (
        <>
          <p>Code sent to {sent}.</p>
          <input style={css.input} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} data-testid="desk-code" autoComplete="one-time-code" />
          <p><button style={css.btn} data-testid="desk-verify" onClick={async () => {
            setError(null);
            try {
              const r = await call<{ session_token: string }>('/api/auth/verify', null, { kind, value, code, device_label: 'Support desk' });
              await call('/api/desk/me', r.session_token);
              onToken(r.session_token);
            } catch (e) { setError((e as Error).message); }
          }}>Open the desk</button></p>
        </>
      )}
      {error ? <p style={{ color: '#A9533B' }}>{error}</p> : null}
    </div>
  );
}

export default function Desk() {
  const [token, setToken] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const known = useRef<Set<string> | null>(null);

  useEffect(() => { setToken(window.localStorage.getItem(KEY)); }, []);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const list = await call<Alert[]>('/api/desk/alerts', token);
      const fresh = list.filter((a) => a.status === 'open' && known.current && !known.current.has(a.id));
      if (fresh.length) {
        try { const a = new Audio('/chime.wav'); a.play().catch(() => undefined); } catch { /* ignore */ }
        document.title = `(${fresh.length}) New alert · SamalaCare desk`;
      }
      known.current = new Set(list.map((a) => a.id));
      setAlerts(list); setError(null);
    } catch (e) {
      setError((e as Error).message);
      if ((e as Error).message.includes('Not allowed')) { window.localStorage.removeItem(KEY); setToken(null); }
    }
  }, [token]);

  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, [load]);

  const act = async (a: Alert, what: 'seen' | 'close') => {
    await call(`/api/desk/alerts/${a.id}/${what}`, token, { note: notes[a.id] || null }).catch((e) => setError((e as Error).message));
    document.title = 'SamalaCare desk';
    load();
  };

  if (!token)
    return <main style={css.page}><div style={{ maxWidth: 640, margin: '0 auto' }}><SignIn onToken={(t) => { window.localStorage.setItem(KEY, t); setToken(t); }} /></div></main>;

  const open = alerts.filter((a) => a.status !== 'closed');
  return (
    <main style={css.page}>
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        <h1 style={{ marginBottom: 4 }}>SamalaCare support desk</h1>
        <p style={{ color: '#5B6B7A', marginTop: 0 }}>{open.length} open · checks every 10 seconds · {new Date().toLocaleTimeString('en-IN')}</p>
        {error ? <p style={{ color: '#A9533B' }}>{error}</p> : null}
        {alerts.length === 0 ? <div style={css.box}>No alerts in the last 24 hours.</div> : null}
        {alerts.map((a) => (
          <div key={a.id} data-testid={`alert-${a.kind}`} style={{ ...css.box, borderLeft: `6px solid ${a.status === 'open' ? '#A9533B' : a.status === 'seen' ? '#C9971C' : '#2F6A52'}` }}>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{a.text}</div>
            <div style={{ color: '#5B6B7A' }}>{timeOf(a.created_at)} · {ago(a.created_at)} · {a.status === 'open' ? 'OPEN' : a.status === 'seen' ? `Seen by ${a.seen_by_name ?? 'desk'}` : 'Closed'}</div>
            {a.lat !== null && a.lng !== null ? <p><a href={`https://maps.google.com/?q=${a.lat},${a.lng}`} target="_blank" rel="noreferrer">Where it happened (map)</a></p> : null}
            {a.last ? <p>Phone last seen {a.last.place ? `at ${a.last.place}` : 'outside safe places'}, {ago(a.last.at)} · <a href={`https://maps.google.com/?q=${a.last.lat},${a.last.lng}`} target="_blank" rel="noreferrer">map</a></p> : null}
            <div>{a.call.map((p) => <a key={p.phone} href={`tel:${p.phone}`} style={{ ...css.ghost, display: 'inline-block', textDecoration: 'none', margin: '4px 8px 4px 0' }}>📞 {p.name}{p.relation ? ` (${p.relation})` : ''} {p.phone}</a>)}</div>
            {a.status !== 'closed' ? (
              <>
                <input style={{ ...css.input, marginTop: 8 }} placeholder="Note (who you called, what happened)" value={notes[a.id] ?? a.note ?? ''} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
                <p>
                  {a.status === 'open' ? <button style={css.btn} data-testid={`seen-${a.id}`} onClick={() => act(a, 'seen')}>I'm on it</button> : null}
                  <button style={css.ghost} data-testid={`close-${a.id}`} onClick={() => act(a, 'close')}>Close: all OK</button>
                </p>
              </>
            ) : a.note ? <p style={{ color: '#5B6B7A' }}>Note: {a.note}</p> : null}
          </div>
        ))}
        <p><button style={css.ghost} onClick={() => { window.localStorage.removeItem(KEY); setToken(null); }}>Log out</button></p>
      </div>
    </main>
  );
}
