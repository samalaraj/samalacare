'use client';

import dynamic from 'next/dynamic';

// The app runs fully in the browser (it keeps its own offline database), so it is not pre-rendered.
const WebApp = dynamic(() => import('../src/WebApp'), { ssr: false, loading: () => <p style={{ fontFamily: 'sans-serif', padding: 24 }}>Loading SamalaCare…</p> });

export default function Page() {
  return <WebApp />;
}
