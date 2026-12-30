/**
 * Opening a page from places that have no navigation at hand: a sheet, a notification, an
 * app icon shortcut. App listens and opens it.
 */
export type OpenRequest = { page: string; params?: Record<string, string> } | { tab: 'today' | 'train' | 'eat' | 'progress'; then?: string };

const listeners = new Set<(r: OpenRequest) => void>();

export function openFromAnywhere(r: OpenRequest) {
  for (const l of listeners) l(r);
}

export function onOpenRequest(l: (r: OpenRequest) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/**
 * "Add to lunch" from a notification, or a barcode from the app icon's Scan: the Eat screen
 * opens with that sheet. If Eat is already open it hears it at once, otherwise it takes it
 * when it opens.
 */
export interface AddRequest {
  meal?: string;
  scan?: boolean;
  /** A barcode already scanned. */
  code?: string;
}
/** The day open on the Eat screen: the + of the tab bar adds to that one. */
let eatDay: string | undefined;
export const setEatDay = (day?: string) => void (eatDay = day);
export const addDay = () => eatDay;

let pending: AddRequest = {};
let listener: ((r: AddRequest) => void) | undefined;

export function requestAdd(r: AddRequest) {
  if (listener) listener(r);
  else pending = { ...pending, ...r };
}

export function onAddRequest(l: (r: AddRequest) => void): () => void {
  const r = pending;
  pending = {};
  if (r.meal || r.scan || r.code) l(r);
  listener = l;
  return () => {
    if (listener === l) listener = undefined;
  };
}

/**
 * The add sheet from a card or a message that's gone once something is logged: the big card moves on
 * to the next meal while I'm still adding to this one, and "Add more" follows a scanned pack. App
 * shows it.
 */
export interface AddTo {
  day: string;
  meal: string;
  /** Straight to the search or the camera. */
  how?: 'search' | 'scan';
  /** From the big card: I'm eating it now. */
  eaten?: boolean;
  planned?: boolean;
}
let addTo: ((r: AddTo) => void) | undefined;
export const openAdd = (r: AddTo) => addTo?.(r);
export function onAdd(l: (r: AddTo) => void): () => void {
  addTo = l;
  return () => {
    if (addTo === l) addTo = undefined;
  };
}
