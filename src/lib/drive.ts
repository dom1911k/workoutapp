import { FOLDER } from '../engine/sync';

/**
 * §11.1 my Google Drive, version 3 of Google's API, the same code on the phone and the laptop.
 * The permission is `drive.file`: Rack sees only files Rack made, never anything else in my Drive.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export interface RemoteFile {
  id: string;
  name: string;
  /** Changes with the contents. */
  md5: string;
  at: number;
}

export interface Remote {
  list(): Promise<RemoteFile[]>;
  read(id: string): Promise<string>;
  /** A new file, or new contents for one that's there. */
  write(name: string, text: string, id?: string): Promise<RemoteFile>;
}

export type Why = 'signin' | 'offline' | 'full' | 'busy' | 'setup' | 'other';
export class DriveError extends Error {
  constructor(
    public why: Why,
    message: string,
  ) {
    super(message);
  }
}

/** Google's answer in plain words, and what kind of problem it is. */
export function driveProblem(status: number, body: string): DriveError {
  let reason = '';
  let message = '';
  try {
    const e = (JSON.parse(body) as { error?: { message?: string; errors?: { reason?: string }[] } }).error;
    reason = e?.errors?.[0]?.reason ?? '';
    message = e?.message ?? '';
  } catch {
    /* not JSON: an error page */
  }
  if (status === 401) return new DriveError('signin', 'The Google sign-in has run out.');
  if (reason === 'storageQuotaExceeded') return new DriveError('full', 'Your Google Drive is full.');
  if (reason === 'accessNotConfigured' || /has not been used in project|is disabled/i.test(message)) return new DriveError('setup', 'The Google Drive API isn’t switched on in your Google project.');
  if (/insufficient/i.test(reason + message)) return new DriveError('signin', 'Google didn’t give Rack access to its Drive folder. Sign in again and tick the Drive box.');
  if (status === 429 || status >= 500 || /rateLimit/i.test(reason)) return new DriveError('busy', 'Google Drive is busy. Rack tries again by itself.');
  return new DriveError('other', `Google Drive answered with an error (${status}${reason ? `, ${reason}` : ''}).`);
}

const through = async (b: Blob, s: CompressionStream | DecompressionStream) => new Response(b.stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array, Uint8Array>));
export const zip = async (text: string) => (await through(new Blob([text]), new CompressionStream('gzip'))).blob();
export const unzip = async (b: Blob) => (await through(b, new DecompressionStream('gzip'))).text();

const API = 'https://www.googleapis.com';
const FIELDS = 'id,name,md5Checksum,modifiedTime';
const FOLDER_TYPE = 'application/vnd.google-apps.folder';
interface ApiFile {
  id: string;
  name: string;
  mimeType?: string;
  md5Checksum?: string;
  modifiedTime?: string;
}
const file = (f: ApiFile): RemoteFile => ({ id: f.id, name: f.name, md5: f.md5Checksum ?? f.modifiedTime ?? '', at: Date.parse(f.modifiedTime ?? '') || 0 });

/** `token` gives the current access; `again` is told when Google refused it, and gets a new one. */
export function driveRemote(token: (refused?: string) => Promise<string>): Remote {
  const call = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const go = async (t: string) => {
      try {
        return await fetch(API + path, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${t}` } });
      } catch {
        throw new DriveError('offline', 'No internet right now.');
      }
    };
    const t = await token();
    let r = await go(t);
    if (r.status === 401) r = await go(await token(t));
    if (!r.ok) throw driveProblem(r.status, await r.text().catch(() => ''));
    return r;
  };
  const json = (path: string, method: string, body: unknown) => call(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json() as Promise<ApiFile>);
  const all = async () => {
    const out: ApiFile[] = [];
    let page = '';
    do {
      const q = new URLSearchParams({ q: 'trashed=false', pageSize: '1000', fields: `nextPageToken,files(${FIELDS},mimeType)`, ...(page ? { pageToken: page } : {}) });
      const r = (await (await call(`/drive/v3/files?${q}`)).json()) as { files?: ApiFile[]; nextPageToken?: string };
      out.push(...(r.files ?? []));
      page = r.nextPageToken ?? '';
    } while (page);
    return out;
  };
  const folder = async () => (await all()).find((f) => f.mimeType === FOLDER_TYPE && f.name === FOLDER)?.id ?? (await json('/drive/v3/files?fields=id', 'POST', { name: FOLDER, mimeType: FOLDER_TYPE })).id;
  return {
    list: async () => (await all()).filter((f) => f.mimeType !== FOLDER_TYPE).map(file),
    read: async (id) => {
      const b = await (await call(`/drive/v3/files/${encodeURIComponent(id)}?alt=media`)).blob();
      try {
        return await unzip(b);
      } catch {
        return ''; // cut off or not ours: read as damaged
      }
    },
    write: async (name, text, id) => {
      const at = id ?? (await json('/drive/v3/files?fields=id', 'POST', { name, parents: [await folder()], mimeType: 'application/gzip' })).id;
      const r = await call(`/upload/drive/v3/files/${encodeURIComponent(at)}?uploadType=media&fields=${FIELDS}`, { method: 'PATCH', headers: { 'Content-Type': 'application/gzip' }, body: await zip(text) });
      return file((await r.json()) as ApiFile);
    },
  };
}
