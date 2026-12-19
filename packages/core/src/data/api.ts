// Talking to the SamalaCare middle layer (.NET). Only sign-in and a few setup steps need it;
// everything else is written to the local database and synced by PowerSync.

export interface MePerson {
  id: string;
  person_code: string;
  display_name: string | null;
  kind: 'adult' | 'ram';
  backup_email: string | null;
  sign_in_methods?: Array<{ kind: string; masked: string; is_backup: boolean }>;
  /** Already belongs to a care circle (so a new device should wait for it to sync, not start setup). */
  has_circle?: boolean;
  has_pin?: boolean;
}

/** What a stranger sees on the QR help page. */
export interface HelpPage {
  name: string;
  know: string | null;
  helps: string | null;
  avoid: string | null;
  contacts: Array<{ name: string; relation: string | null; phone: string }>;
  updated_at: string;
}

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export class Api {
  constructor(public baseUrl: string, private token: () => string | null) {}

  url(path: string) {
    return this.baseUrl.replace(/\/+$/, '') + path;
  }

  async call<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
    let res: Response;
    try {
      const token = this.token();
      res = await fetch(this.url(path), {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      console.warn(`SamalaCare: could not reach ${this.url(path)}: ${e instanceof Error ? e.message : String(e)}`);
      throw new ApiError("Can't reach SamalaCare right now. Check the internet and try again.", 0);
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) throw new ApiError(data.error ?? (res.status === 401 ? 'Please sign in again.' : 'Something went wrong. Please try again.'), res.status);
    return data as T;
  }

  startSignIn(kind: 'mobile' | 'email', value: string) {
    return this.call<{ sent_to: string; demo_code?: string | null }>('/api/auth/start', { kind, value });
  }
  verifySignIn(kind: 'mobile' | 'email', value: string, code: string, deviceLabel: string) {
    return this.call<{ session_token: string; is_new: boolean; person: MePerson }>('/api/auth/verify', { kind, value, code, device_label: deviceLabel });
  }
  lookup(kind: 'mobile' | 'email', value: string) {
    return this.call<{ exists: boolean; has_pin: boolean }>('/api/auth/lookup', { kind, value });
  }
  pinLogin(kind: 'mobile' | 'email', value: string, pin: string, deviceLabel: string) {
    return this.call<{ session_token: string; is_new: boolean; person: MePerson }>('/api/auth/pin', { kind, value, pin, device_label: deviceLabel });
  }
  setPin(pin: string) { return this.call<MePerson>('/api/me/pin', { pin }); }
  pair(code: string, deviceLabel: string) {
    return this.call<{ session_token: string; is_new: boolean; person: MePerson }>('/api/auth/pair', { code, device_label: deviceLabel });
  }
  me() { return this.call<MePerson>('/api/me'); }
  /** "Find Ram's phone now": his phone answers with where it is (at once if the app is open, else within about 15 minutes). */
  askLocation() { return this.call<{ ok: boolean; asked_at: string | null }>('/api/location/ask', {}); }
  updateMe(p: { display_name?: string; skip_backup?: boolean }) { return this.call<MePerson>('/api/me', p); }
  syncToken() { return this.call<{ token: string; expires_at: string; powersync_url: string }>('/api/auth/token', {}); }
  signOut() { return this.call('/api/auth/signout', {}); }
  startBackupEmail(email: string) { return this.call<{ sent_to: string; demo_code?: string | null }>('/api/me/backup-email/start', { email }); }
  verifyBackupEmail(email: string, code: string) { return this.call<MePerson>('/api/me/backup-email/verify', { email, code }); }
  ramPairing(circleId: string) { return this.call<{ code: string; expires_in_minutes: number }>(`/api/circles/${circleId}/ram-pairing`, {}); }
  helpLink(circleId: string, action: 'make' | 'stop') { return this.call<{ token: string | null }>(`/api/circles/${circleId}/help-link`, { action }); }
  help(token: string) { return this.call<HelpPage>(`/api/help/${encodeURIComponent(token)}`); }
  startMobileChange(mobile: string) { return this.call<{ sent_to: string; demo_code?: string | null }>('/api/me/mobile/start', { mobile }); }
  verifyMobileChange(mobile: string, code: string) { return this.call<MePerson>('/api/me/mobile/verify', { mobile, code }); }
  upload(batch: unknown[]) { return this.call<{ ok: boolean; skipped: number }>('/api/sync/upload', { batch }); }
  health() { return this.call<{ ok: boolean }>('/api/health'); }
}
