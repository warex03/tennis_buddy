/** localStorage that never throws: private windows and full disks must not stop a match. */
export const local = {
  get<T>(key: string): T | null { try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null } catch { return null } },
  set(key: string, value: unknown): boolean { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false } },
};

/** crypto.randomUUID only exists on https and localhost; a phone on the club's Wi-Fi may open a plain http address. */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o, 1/i/l: people type these
const pick = (from: string, n: number) => [...crypto.getRandomValues(new Uint32Array(n))].map(x => from[x % from.length]).join('');

/** "Saturday Open" → "saturday-open-k3f9": short enough to type next to a court. */
export function makeSlug(name: string): string {
  const s = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
  return `${s || 'tennis'}-${pick(LETTERS, 4)}`;
}
export const makePin = () => pick('0123456789', 6);
