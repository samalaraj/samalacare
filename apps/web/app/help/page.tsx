'use client';

import React, { useEffect, useState } from 'react';

// The page a stranger sees after scanning the QR code on Ram's phone or ID card.
// It shows only the help card the family wrote, and who to call. No sign-in needed.

interface HelpPage {
  name: string;
  know: string | null;
  helps: string | null;
  avoid: string | null;
  contacts: Array<{ name: string; relation: string | null; phone: string }>;
}

const box: React.CSSProperties = { background: '#fff', border: '1px solid #DCE5EE', borderRadius: 20, padding: 18, margin: '12px 0' };
const label: React.CSSProperties = { fontSize: 13, fontWeight: 700, letterSpacing: 1, color: '#5B6B7A', textTransform: 'uppercase', margin: '14px 0 4px' };

export default function Help() {
  const [data, setData] = useState<HelpPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('t') ?? '';
    const base = process.env.NEXT_PUBLIC_SERVER_URL || '';
    fetch(`${base}/api/help/${encodeURIComponent(t)}`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? 'This help card link is not active.'); setData(j); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Please try again.'));
  }, []);
  return (
    <main style={{ fontFamily: 'AtkinsonHyperlegible, system-ui, sans-serif', color: '#22313F', background: '#F5F8FB', minHeight: '100vh', padding: 16 }}>
      <div style={{ maxWidth: 560, margin: '0 auto', fontSize: 19, lineHeight: 1.5 }}>
        {!data && !error ? <p>Loading the help card…</p> : null}
        {error ? <div style={box}><p>{error}</p><p style={{ color: '#5B6B7A' }}>If someone needs help now, please call 112.</p></div> : null}
        {data ? (
          <>
            <div style={{ ...box, border: '2px solid #3A6788' }}>
              <div style={label}>Help card</div>
              <h1 style={{ margin: '4px 0 8px', fontSize: 30 }}>{data.name}</h1>
              {data.know ? <p>{data.know}</p> : null}
              {data.helps ? <><div style={label}>What helps</div><p style={{ margin: 0 }}>{data.helps}</p></> : null}
              {data.avoid ? <><div style={label}>Please avoid</div><p style={{ margin: 0 }}>{data.avoid}</p></> : null}
            </div>
            {data.contacts.length ? (
              <div style={box}>
                <div style={label}>Please call</div>
                {data.contacts.map((c) => (
                  <a key={c.phone} href={`tel:${c.phone}`} style={{ display: 'block', background: '#3A6788', color: '#fff', borderRadius: 18, padding: '14px 18px', margin: '10px 0', textDecoration: 'none', fontWeight: 700 }}>
                    📞 Call {c.name}{c.relation ? ` (${c.relation})` : ''} · {c.phone}
                  </a>
                ))}
              </div>
            ) : null}
            <p style={{ fontSize: 15, color: '#5B6B7A' }}>Thank you for helping. If anyone is unsafe, call 112. This card was written by {data.name}&apos;s family on SamalaCare.</p>
          </>
        ) : null}
      </div>
    </main>
  );
}
