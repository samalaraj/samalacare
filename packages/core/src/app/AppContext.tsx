import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { PowerSyncContext, useQuery, useStatus } from '@powersync/react';
import type { PlatformServices } from '../services';
import { Api, ApiError, MePerson } from '../data/api';
import { SamalaConnector, countWaiting, sendWaiting } from '../data/connector';
import { Button, Card, Gap, T } from '../ui/kit';
import { View } from 'react-native';
import type { Actor } from '../data/actions';
import { ChildWords, childWords } from '../logic/child';

export interface Session {
  serverUrl: string;
  token: string;
  person: MePerson;
  mode: 'parent' | 'ram';
  isNew?: boolean;
}

export interface Route { name: string; params?: Record<string, unknown> }

interface Ctx {
  services: PlatformServices;
  session: Session | null;
  api: Api;
  db: AbstractPowerSyncDatabase | null;
  serverUrl: string;
  setServerUrl(url: string): Promise<void>;
  signIn(s: Session): Promise<void>;
  /** Logs out. If changes on this phone have not been sent, asks first (unless force) so nothing is lost. */
  signOut(force?: boolean): Promise<void>;
  updateSession(p: Partial<Session>): Promise<void>;
  route: Route;
  go(name: string, params?: Record<string, unknown>): void;
  back(): void;
  home(): void;
  settings: Settings;
  setSetting<K extends keyof Settings>(k: K, v: Settings[K]): void;
}

export interface Settings { readAloud: boolean; aiEnabled: boolean; sosOnLock: boolean; shareDevice: boolean; cues: boolean }
const DEFAULT_SETTINGS: Settings = { readAloud: true, aiEnabled: true, sosOnLock: false, shareDevice: false, cues: true };

const AppCtx = createContext<Ctx | null>(null);
const SESSION_KEY = 'samalacare.session';
const SERVER_KEY = 'samalacare.server';
const SETTINGS_KEY = 'samalacare.settings';

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside AppProvider');
  return c;
}

export function AppProvider({ services, children, loading }: { services: PlatformServices; children: React.ReactNode; loading: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [db, setDb] = useState<AbstractPowerSyncDatabase | null>(null);
  const [serverUrl, setServer] = useState(services.defaultServerUrl);
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [blockedLogout, setBlockedLogout] = useState<number | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const watchdog = useRef<ReturnType<typeof setInterval> | null>(null);
  sessionRef.current = session;

  const api = useMemo(() => new Api(session?.serverUrl ?? serverUrl, () => sessionRef.current?.token ?? null), [session?.serverUrl, serverUrl]);

  const openFor = useCallback(async (s: Session) => {
    const database = await services.openDatabase(s.person.id);
    const connectorApi = new Api(s.serverUrl, () => sessionRef.current?.token ?? null);
    const connector = new SamalaConnector(connectorApi, () => { /* token revoked: keep local data, show sign-in on next start */ });
    database.connect(connector).catch(() => undefined);
    setDb(database);
    // Watchdog: after the internet comes back, a phone can keep a dead connection open for minutes
    // while changes wait. If changes have been waiting with no progress for about 40 seconds and
    // the server answers, start a fresh connection so they send straight away.
    if (watchdog.current) clearInterval(watchdog.current);
    let lastKey = '';
    let still = 0;
    watchdog.current = setInterval(async () => {
      try {
        if (database.closed) { if (watchdog.current) clearInterval(watchdog.current); return; }
        const rows = await database.getAll<{ id: number }>('SELECT id FROM ps_crud ORDER BY id LIMIT 1');
        const key = rows.length ? String(rows[0].id) : '';
        still = key && key === lastKey ? still + 1 : 0;
        lastKey = key;
        if (still < 2) return;
        await connectorApi.health();
        still = 0;
        await database.disconnect();
        database.connect(connector).catch(() => undefined);
      } catch { /* still offline, or closing */ }
    }, 20000);
  }, [services]);

  useEffect(() => {
    (async () => {
      const [raw, srv, st] = await Promise.all([
        services.storage.get(SESSION_KEY), services.storage.get(SERVER_KEY), services.storage.get(SETTINGS_KEY),
      ]);
      if (srv && services.canChangeServer) setServer(srv);
      if (st) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(st) });
      if (raw) {
        const s = JSON.parse(raw) as Session;
        setSession(s);
        await openFor(s);
        // Refresh the account details in the background (works offline: the saved copy is used).
        new Api(s.serverUrl, () => s.token).me().then(async (person) => {
          const next = { ...s, person: { ...s.person, ...person } };
          setSession(next);
          await services.storage.set(SESSION_KEY, JSON.stringify(next));
        }).catch(() => undefined);
      }
      setReady(true);
    })();
  }, [services, openFor]);

  useEffect(() => {
    if (!services.onBack) return;
    return services.onBack(() => {
      if (stack.length > 1) { setStack((st) => st.slice(0, -1)); return true; }
      return false;
    });
  }, [services, stack.length]);

  const value: Ctx = {
    services, session, api, db, serverUrl,
    async setServerUrl(url) {
      let clean = url.trim().replace(/\/+$/, '');
      if (clean && !/^https?:\/\//i.test(clean)) clean = `https://${clean}`;
      let ok = false;
      try { const u = new URL(clean); ok = (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname; } catch { /* not an address */ }
      if (!ok) throw new ApiError("That address doesn't look right. It should look like https://care.example.in", 0);
      setServer(clean);
      await services.storage.set(SERVER_KEY, clean);
    },
    async signIn(s) {
      await services.storage.set(SESSION_KEY, JSON.stringify(s));
      setSession(s);
      setStack([{ name: 'home' }]);
      await openFor(s);
    },
    async updateSession(p) {
      const cur = sessionRef.current;
      if (!cur) return;
      const next = { ...cur, ...p };
      setSession(next);
      await services.storage.set(SESSION_KEY, JSON.stringify(next));
    },
    async signOut(force) {
      // Logging out clears this phone's copy. Unsent changes would be lost, so send them first, and
      // if they cannot go (no internet) ask before throwing them away.
      if (!force && db) {
        let left = await countWaiting(db);
        if (left > 0) {
          try { await Promise.race([sendWaiting(db, api), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 8000))]); } catch { /* offline */ }
          left = await countWaiting(db);
        }
        if (left > 0) { setBlockedLogout(left); return; }
      }
      setBlockedLogout(null);
      try { await api.signOut(); } catch { /* offline: the server session simply expires */ }
      if (watchdog.current) { clearInterval(watchdog.current); watchdog.current = null; }
      try { await db?.disconnectAndClear(); } catch { /* ignore */ }
      await services.storage.remove(SESSION_KEY);
      setDb(null);
      setSession(null);
      setStack([{ name: 'home' }]);
    },
    route: stack[stack.length - 1],
    go: (name, params) => setStack((st) => [...st, { name, params }]),
    back: () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st)),
    home: () => setStack([{ name: 'home' }]),
    settings,
    setSetting(k, v) {
      const next = { ...settings, [k]: v };
      setSettings(next);
      services.storage.set(SETTINGS_KEY, JSON.stringify(next));
    },
  };

  if (!ready) return <>{loading}</>;
  return (
    <AppCtx.Provider value={value}>
      {db ? <PowerSyncContext.Provider value={db}>{children}</PowerSyncContext.Provider> : children}
      {blockedLogout ? (
        <View testID="logout-guard" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
          <Card>
            <T bold large>Not everything has been sent</T>
            <T>{blockedLogout} change{blockedLogout === 1 ? '' : 's'} on this phone {blockedLogout === 1 ? 'has' : 'have'} not reached the server yet (no internet). If you log out now {blockedLogout === 1 ? 'it' : 'they'} will be lost.</T>
            <Gap />
            <Button testID="logout-wait" label="Stay and send first" onPress={() => setBlockedLogout(null)} />
            <Button testID="logout-anyway" variant="ghost" label="Log out anyway" onPress={() => value.signOut(true)} />
          </Card>
        </View>
      ) : null}
    </AppCtx.Provider>
  );
}

// ---------- The child's circle, from the local database ----------

export interface CircleInfo {
  loading: boolean;
  circleId: string | null;
  role: string | null;
  myName: string;
  ramName: string;
  /** The child's own name and pronouns, for every text on screen. */
  child: ChildWords;
  actor: Actor | null;
  /** This person's own place in the circle (shift hours for caregivers). */
  member: { id: string; shift_start: string | null; shift_end: string | null; shift_days: string | null; on_shift: number | null } | null;
  me: { id: string; display_name: string | null; backup_email: string | null; backup_skipped_at: string | null; person_code: string | null } | null;
}

type MembershipRow = { id: string; circle_id: string; role: string; display_name: string; shift_start: string | null; shift_end: string | null; shift_days: string | null; on_shift: number | null };
const lastMembership = new Map<string, { m: MembershipRow; at: number }>();

export function useCircle(): CircleInfo {
  const { session } = useApp();
  const personId = session?.person.id ?? '';
  const status = useStatus();
  const mine = useQuery<MembershipRow>(
    "SELECT id, circle_id, role, display_name, shift_start, shift_end, shift_days, on_shift FROM membership WHERE person_id = ? AND status = 'active' ORDER BY created_at LIMIT 1",
    [personId],
  );
  // Right after a new circle is made, the first sync can leave the membership row missing for a
  // moment. Keep the last one seen for this person for a few seconds, so taps and screens don't
  // reset during that gap.
  const fresh = mine.data[0];
  if (fresh && personId) lastMembership.set(personId, { m: fresh, at: Date.now() });
  const kept = lastMembership.get(personId);
  const m = fresh ?? (kept && Date.now() - kept.at < 20000 ? kept.m : undefined);
  const prof = useQuery<{ name: string | null; pronoun: string | null; about: string | null }>('SELECT name, pronoun, about FROM ram_profile WHERE circle_id = ?', [m?.circle_id ?? '']);
  const me = useQuery<CircleInfo['me'] & object>('SELECT id, display_name, backup_email, backup_skipped_at, person_code FROM person WHERE id = ?', [personId]);
  const myName = me.data[0]?.display_name ?? session?.person.display_name ?? 'You';
  const child = childWords(prof.data[0]?.name ?? (session?.mode === 'ram' ? session.person.display_name : null), prof.data[0]?.pronoun, prof.data[0]?.about);
  const ramName = child.name;
  return {
    loading: mine.isLoading || (!m && !status.hasSynced),
    circleId: m?.circle_id ?? null,
    role: m?.role ?? null,
    myName,
    ramName,
    child,
    me: me.data[0] ?? null,
    member: m ? { id: m.id, shift_start: m.shift_start, shift_end: m.shift_end, shift_days: m.shift_days, on_shift: m.on_shift } : null,
    actor: m ? { personId, name: m.role === 'ram' ? ramName : myName, role: m.role, circleId: m.circle_id } : null,
  };
}

/** Ids of rows written on this device and not yet sent to the server. */
export function usePending(): Set<string> & { checked?: boolean } {
  const { db } = useApp();
  const [ids, setIds] = useState<Set<string> & { checked?: boolean }>(new Set());
  useEffect(() => {
    if (!db) return;
    let stop = false;
    const tick = async () => {
      try {
        const rows = await db.getAll<{ data: string }>('SELECT data FROM ps_crud');
        const next: Set<string> & { checked?: boolean } = new Set<string>();
        next.checked = true;
        for (const r of rows) { try { next.add(JSON.parse(r.data).id); } catch { /* ignore */ } }
        if (!stop) setIds(next);
      } catch { /* table not ready yet */ }
    };
    tick();
    const t = setInterval(tick, 2500);
    return () => { stop = true; clearInterval(t); };
  }, [db]);
  return ids;
}
