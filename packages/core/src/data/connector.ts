import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/common';
import { Api, ApiError } from './api';

/**
 * Connects the local database to the server:
 * - fetchCredentials: gets a short sync token from the .NET API
 * - uploadData: sends changes made on this device (the "outbox") to the .NET API
 */
export class SamalaConnector implements PowerSyncBackendConnector {
  constructor(private api: Api, private onSignedOut: () => void) {}

  async fetchCredentials(): Promise<PowerSyncCredentials | null> {
    try {
      const t = await this.api.syncToken();
      // The server gives its public PowerSync address; a relative one is resolved against the API address.
      const endpoint = /^https?:\/\//.test(t.powersync_url) ? t.powersync_url : this.api.url(t.powersync_url).replace(/\/+$/, ''); // a relative address, such as /, uses this server
      return { endpoint, token: t.token, expiresAt: new Date(t.expires_at) };
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) this.onSignedOut();
      throw e;
    }
  }

  async uploadData(db: AbstractPowerSyncDatabase): Promise<void> {
    await sendWaiting(db, this.api);
  }
}

/** Sends everything waiting on this device, in order, a transaction at a time. Throws when offline. */
export async function sendWaiting(db: AbstractPowerSyncDatabase, api: Api): Promise<void> {
  for (;;) {
    const tx = await db.getNextCrudTransaction();
    if (!tx) return;
    const batch = tx.crud.map((op) => ({ op: op.op, type: op.table, id: op.id, data: op.opData ?? {} }));
    await api.upload(batch); // throws when offline; PowerSync retries later
    await tx.complete();
  }
}

/** How many changes on this device have not reached the server yet. */
export async function countWaiting(db: AbstractPowerSyncDatabase): Promise<number> {
  try { return (await db.getAll<{ n: number }>('SELECT count(*) AS n FROM ps_crud'))[0]?.n ?? 0; } catch { return 0; }
}
