import { SYNC } from '../engine/tuning';
import { DRIVE_SCOPE, DriveError } from './drive';
import { isNative, Rack } from './native';

/**
 * §11.1 access to my Drive. On the phone Google Play services hands it out, silently after the
 * first yes. On the laptop it comes from Google's own sign-in window and lasts about an hour; it's
 * kept only in this browser tab. Rack never sees my Google password.
 */

/**
 * Which app is asking, from my own Google project (docs/google-setup.md). Not a secret: Google
 * shows it to every visitor and only accepts it from this website's address.
 */
export const WEB_CLIENT_ID: string = (import.meta.env.VITE_GOOGLE_CLIENT as string | undefined) ?? '792943263224-cv8fvj6bhspuvhdok83d7iai7e1gpdv7.apps.googleusercontent.com';

interface TokenAnswer {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
}
interface GoogleOAuth {
  initTokenClient(o: { client_id: string; scope: string; prompt: string; login_hint?: string; callback: (r: TokenAnswer) => void; error_callback: (e: { type: string }) => void }): { requestAccessToken(): void };
}
const oauth = () => (window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth } } }).google?.accounts?.oauth2;

const KEPT = 'rack.google.token';
/** My address, so Google doesn't ask which account each time. Only on this laptop. */
const HINT = 'rack.google.account';

interface Access {
  token: string;
  until: number;
}
let access: Access | undefined;
let phoneToken: string | undefined;
const keep = (a: Access | undefined) => {
  access = a;
  if (a) sessionStorage.setItem(KEPT, JSON.stringify(a));
  else sessionStorage.removeItem(KEPT);
};
const kept = (): Access | undefined => {
  if (!access)
    try {
      access = (JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as Access | null) ?? undefined;
    } catch {
      /* unreadable: sign in again */
    }
  return access && access.until - SYNC.tokenSpareMs > Date.now() ? access : undefined;
};

let script: Promise<void> | undefined;
/** Google's sign-in, loaded before the click so the browser lets its window open. */
export function loadGoogle(): Promise<void> {
  if (oauth()) return Promise.resolve();
  script ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove();
      script = undefined;
      reject(new DriveError('offline', 'Google’s sign-in didn’t load. Check the internet, or whether this network blocks accounts.google.com.'));
    };
    document.head.append(s);
  });
  return script;
}

async function signInWindow(): Promise<string> {
  if (!WEB_CLIENT_ID) throw new DriveError('setup', 'This website isn’t connected to your Google project yet.');
  await loadGoogle();
  const answer = await new Promise<TokenAnswer>((resolve, reject) => {
    oauth()!
      .initTokenClient({
        client_id: WEB_CLIENT_ID,
        scope: DRIVE_SCOPE,
        prompt: '',
        login_hint: localStorage.getItem(HINT) ?? undefined,
        callback: resolve,
        error_callback: (e) => reject(new DriveError('signin', e.type === 'popup_failed_to_open' ? 'The browser blocked Google’s window. Allow pop-ups for this page, then try again.' : 'The Google window was closed before it was done.')),
      })
      .requestAccessToken();
  });
  if (!answer.access_token) throw new DriveError('signin', answer.error === 'access_denied' ? 'Google said no: access wasn’t allowed.' : `Google’s sign-in didn’t work (${answer.error ?? 'no answer'}).`);
  if (!answer.scope?.split(' ').includes(DRIVE_SCOPE)) throw new DriveError('signin', 'Google didn’t give Rack access to its Drive folder. Sign in again and tick the Drive box.');
  keep({ token: answer.access_token, until: Date.now() + Number(answer.expires_in ?? 3600) * 1000 });
  void rememberAccount(answer.access_token);
  return answer.access_token;
}

async function rememberAccount(token: string) {
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: `Bearer ${token}` } });
    const mail = ((await r.json()) as { user?: { emailAddress?: string } }).user?.emailAddress;
    if (mail) localStorage.setItem(HINT, mail);
  } catch {
    /* Google asks which account next time */
  }
}

/**
 * The current access. With `ask` Google may open its window (only from a tap); without it, a
 * missing or run-out sign-in is an error of kind "signin". `refused` is one Google didn't take.
 */
export async function googleToken(o: { ask?: boolean; refused?: string } = {}): Promise<string> {
  if (isNative) {
    // Google Play services isn't asked each time: this one is good until Drive refuses it.
    if (!o.ask && phoneToken && phoneToken !== o.refused) return phoneToken;
    phoneToken = undefined;
    const r = await Rack.driveToken({ ask: !!o.ask, refused: o.refused }).catch((e: Error & { code?: string }) => {
      throw new DriveError(e.code === 'OFFLINE' ? 'offline' : e.code === 'SETUP' ? 'setup' : 'signin', e.message);
    });
    if (!r.token) throw new DriveError('signin', r.cancelled ? 'Nothing was allowed, so sync is off.' : 'Google wants you to allow Rack’s Drive folder again.');
    return (phoneToken = r.token);
  }
  const a = kept();
  if (a && a.token !== o.refused) return a.token;
  keep(undefined);
  if (!o.ask) throw new DriveError('signin', 'Sign in with Google to sync.');
  return signInWindow();
}

export const forgetGoogle = () => {
  phoneToken = undefined;
  keep(undefined);
  localStorage.removeItem(HINT);
};
