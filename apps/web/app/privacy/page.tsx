'use client';

import React, { useEffect, useState } from 'react';

// The privacy page: what SamalaCare keeps, where, for how long, and how to get a copy or delete it.
// Needed for the Play Store listing, and linked from the app under More.

interface Info { product: string; operator: string; contact_email: string; location_days: number }

const h2: React.CSSProperties = { fontSize: 20, margin: '24px 0 6px' };

export default function Privacy() {
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    const base = process.env.NEXT_PUBLIC_SERVER_URL || '';
    fetch(`${base}/api/info`).then((r) => r.json()).then(setInfo).catch(() => undefined);
  }, []);
  const who = info?.operator || 'the people who run this SamalaCare server';
  const email = info?.contact_email;
  return (
    <main style={{ fontFamily: 'AtkinsonHyperlegible, system-ui, sans-serif', color: '#22313F', background: '#F5F8FB', minHeight: '100vh', padding: 16 }}>
      <div style={{ maxWidth: 680, margin: '0 auto', lineHeight: 1.55 }}>
        <h1 style={{ fontSize: 28 }}>SamalaCare privacy</h1>
        <p>SamalaCare helps a family, and the people they choose, look after someone they love. It is run by {who}. This page says, in plain words, what it keeps and why.</p>

        <h2 style={h2}>What SamalaCare keeps</h2>
        <ul>
          <li><b>About you:</b> your name, the mobile number or email you sign in with, a backup email if you add one, and a PIN if you set one (kept only as a scrambled code).</li>
          <li><b>About the person you care for:</b> what the family writes or says in the app: the daily routine, notes, stars, the calm plan, the help card, therapy sessions, rewards, photos, videos and music you add, and the Care Passport lines you keep.</li>
          <li><b>Location, only if a parent turns it on:</b> where the cared-for person's phone is, so the family can be told if it leaves a safe place. Location history is deleted after {info?.location_days ?? 30} days.</li>
          <li><b>Phone details, only if you turn it on:</b> the phone's model, memory and how fast the small AI runs, to choose which phones work well. Nothing about the person you care for.</li>
          <li><b>Consents:</b> each yes or no you give, and when.</li>
        </ul>

        <h2 style={h2}>Who can see it</h2>
        <p>Only the people in your family's care circle, and only their part. Caregivers see the person's day only around their shift hours. Therapists and centres see the help card, the calm plan and their own sessions. This is checked on the server, not only in the app.</p>
        <p>The help card's QR page shows only what the family wrote on the help card, and the family can stop that link at any time.</p>
        <p>If your family uses the support desk, the desk sees alerts (SOS, "I need help", leaving a safe place) and the family's phone numbers, so they can call.</p>

        <h2 style={h2}>The AI</h2>
        <p>The small AI that turns what you say into timeline entries runs on your own phone or computer. What you say is not sent to any AI company. Your information is never used to train AI.</p>

        <h2 style={h2}>Where it is kept</h2>
        <p>On the SamalaCare server and on the phones of your care circle, so the app works with no internet. Information travels over encrypted connections. Text messages for sign-in codes and alerts go through an SMS company in India.</p>

        <h2 style={h2}>Your choices</h2>
        <ul>
          <li>Turn location off any time: your child's tab → Safe places.</li>
          <li>Remove someone from the care circle any time: Care circle → tap the person.</li>
          <li><b>Get a copy of your family's information, or have it deleted:</b> {email ? <>write to <a href={`mailto:${email}`}>{email}</a></> : 'write to the email address shown in the app under More → Privacy and your data'}. We reply within 30 days.</li>
        </ul>

        <h2 style={h2}>Not a medical service</h2>
        <p>SamalaCare holds your family's own know-how. It does not give medical advice. In an emergency, call 112.</p>

        <p style={{ color: '#5B6B7A', fontSize: 14, marginTop: 28 }}>Last updated: 11 December 2026.</p>
      </div>
    </main>
  );
}
