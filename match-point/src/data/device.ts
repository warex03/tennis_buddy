import { local, uuid } from '@/lib/local';
import { md5 } from './md5';

let id: string | null = null, hash: string | null = null;

/** This browser's secret lock token. Only ever sent to our own RPCs. */
export function deviceId(): string {
  if (!id) { id = local.get<string>('mp-device'); if (!id) { id = uuid(); local.set('mp-device', id) } }
  return id;
}
/** How the same device looks in synced rows. */
export const deviceHash = (): string => (hash ??= md5(deviceId()));
