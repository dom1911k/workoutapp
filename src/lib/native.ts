import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { GapNote } from '../engine/note';
import type { WidgetDay } from '../engine/widget';

/**
 * Rack's own Android code (RackPlugin.kt), seen from the app. In the browser (development,
 * screenshots) the plugin isn't there: check `isNative` before calling.
 */

export const isNative = Capacitor.isNativePlatform();

export interface BackupFile {
  name: string;
  uri: string;
  at: number;
  bytes: number;
}

export interface BackupInfo {
  /** "Documents/Rack/Backups" */
  folder: string;
  files: BackupFile[];
  lastAt: number;
  lastName: string | null;
  lastError: string | null;
  /** When a backup was last handed to another app (Drive, mail) through "Send backup". */
  lastSentAt: number;
  /** Set when this call wrote a file. */
  written?: string | null;
}

export interface TimerState {
  running: boolean;
  /** When the timer rings (epoch ms), while running. */
  endAt: number;
  startedAt: number;
  title: string;
  /** The last time a timer rang: for the phone test. */
  lastRing: RingReport | null;
}

export interface RingReport {
  /** When it should have rung. */
  dueAt: number;
  /** When it rang. */
  firedAt: number;
  /** The screen was on when it rang. */
  screenOn: boolean;
  /** Rack was on screen when it rang. */
  appVisible: boolean;
  /** Seconds the timer was set to, including any +30 s. */
  seconds: number;
  vibrated: boolean;
  sound: boolean;
}

export interface ScanResult {
  cancelled?: boolean;
  value?: string;
  /** "EAN_13", "UPC_A", … */
  format?: string;
  /** From the tap to the result. */
  ms?: number;
}

export interface OcrElement {
  text: string;
  /** left, top, right, bottom in image pixels */
  box: [number, number, number, number];
}
export interface OcrLine extends OcrElement {
  elements: OcrElement[];
}
export interface OcrResult {
  cancelled?: boolean;
  lines?: OcrLine[];
  width?: number;
  height?: number;
  /** Time spent reading the photo (not taking it). */
  ms?: number;
}

/** Every day; just before a restore; just before a clean start (§11.2). */
export type BackupKind = 'daily' | 'before-restore' | 'before-clean-start';

export interface RackPlugin {
  systemDark(): Promise<{ dark: boolean }>;
  /** Keeps the screen on while true (the workout screen). */
  keepAwake(o: { on: boolean }): Promise<void>;

  writeBackup(o: { text: string; kind: BackupKind; day: string; keep: number }): Promise<BackupInfo>;
  backups(): Promise<BackupInfo>;
  readFile(o: { uri: string }): Promise<{ text: string }>;
  pickFile(): Promise<{ text?: string; name?: string; cancelled?: boolean }>;
  shareBackup(o: { name: string; text: string }): Promise<void>;

  notificationsAllowed(): Promise<{ allowed: boolean }>;
  askNotifications(): Promise<{ allowed: boolean }>;
  startTimer(o: { seconds: number; title: string; text: string }): Promise<TimerState>;
  extendTimer(o: { seconds: number }): Promise<TimerState>;
  skipTimer(): Promise<TimerState>;
  timer(): Promise<TimerState>;

  scannerReady(): Promise<{ barcode: boolean; text: boolean }>;
  prepareScanner(): Promise<{ started: boolean }>;
  scanBarcode(): Promise<ScanResult>;
  /** With `withPhoto`, a shrunk copy of the label photo comes back too, for the AI helper (§6.6). */
  readLabel(o?: { withPhoto?: boolean; longSide?: number; quality?: number }): Promise<OcrResult & { photo?: string }>;

  /** §6.6 a meal photo from the camera app, shrunk and upright, as base64 JPEG without metadata. */
  takePhoto(o: { longSide: number; quality: number }): Promise<{ cancelled?: boolean; data?: string; width?: number; height?: number }>;
  /** §9 a photo from the gallery (Android's photo picker, no permission), shrunk the same way. */
  pickPhoto(o: { longSide: number; quality: number }): Promise<{ cancelled?: boolean; data?: string; width?: number; height?: number }>;
  /** §6.6 the AI helper's key, encrypted with the Android Keystore (AiKey.kt). */
  aiKeySave(o: { key: string }): Promise<{ saved: boolean; hint?: string }>;
  aiKeyStatus(): Promise<{ saved: boolean; hint?: string }>;
  aiKeyRead(): Promise<{ key: string }>;
  aiKeyDelete(): Promise<{ saved: boolean }>;
  /** Part B: the request onto the clipboard, then the share straight to the Claude app (or the share menu). */
  shareToClaude(o: { text: string; photo?: string }): Promise<{ app: 'claude' | 'chooser'; installed: boolean }>;
  claudeInstalled(): Promise<{ installed: boolean }>;
  clipboardText(): Promise<{ text?: string }>;
  /** §11 the summary for Claude onto the clipboard. */
  copyText(o: { text: string; label?: string }): Promise<{ copied: boolean }>;
  claudeCleanup(): Promise<void>;

  /** §6.1 the note after a long gap: Android sends it and keeps the answers until Rack opens. */
  setNote(o: { day: string; logged: string[]; ate: number; note?: GapNote; quietFrom: string; quietTo: string; maxPerDay: number }): Promise<void>;
  takeNoteAnswers(): Promise<{ answers: { day: string; meal: string; answer: 'usual' | 'skipped'; at: number }[] }>;
  /** A barcode scanned from the app icon's "Scan" shortcut before the app was ready. */
  takeShortcutScan(): Promise<ScanResult & { pending?: boolean }>;

  /** §10.7 what the home screen widget shows on the coming days (engine/widget.ts). */
  setWidget(o: { days: WidgetDay[] }): Promise<void>;
  /** Android's own question "Add widget to the home screen?". `supported` is false if the launcher has none. */
  addWidget(): Promise<{ supported: boolean; placed: number }>;

  /** §11.1 access to Rack's own folder in my Google Drive. Without `ask` it never opens a window. */
  driveToken(o: { ask: boolean; refused?: string }): Promise<{ token?: string; needsAsk?: boolean; cancelled?: boolean }>;

  /** GET with Rack's own User-Agent, to Open Food Facts only. */
  httpGet(o: { url: string }): Promise<{ status: number; text: string }>;

  addListener(event: 'timer', cb: (s: TimerState) => void): Promise<PluginListenerHandle>;
  /** "Ate my usual" or "Skipped" was tapped in a notification while Rack is open. */
  addListener(event: 'noteAnswer', cb: () => void): Promise<PluginListenerHandle>;
}

export const Rack = registerPlugin<RackPlugin>('Rack');
