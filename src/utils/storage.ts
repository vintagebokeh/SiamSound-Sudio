import { ExportOptions, TranscriptSession, TtsClipItem, UiLanguage } from '../types';

const DB_NAME = 'siamsound-studio-db';
const DB_VERSION = 1;
const SESSIONS_STORE = 'sessions';
const TTS_STORE = 'tts_clips';

const PREF_LANG_KEY = 'siamsound_ui_lang';
const PREF_EXPORT_KEY = 'siamsound_export_prefs';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
        db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(TTS_STORE)) {
        db.createObjectStore(TTS_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadAllSessions(): Promise<TranscriptSession[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, 'readonly');
    const store = tx.objectStore(SESSIONS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as TranscriptSession[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveSession(session: TranscriptSession): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, 'readwrite');
    tx.objectStore(SESSIONS_STORE).put(session);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeSession(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, 'readwrite');
    tx.objectStore(SESSIONS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllTtsClips(): Promise<TtsClipItem[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TTS_STORE, 'readonly');
    const store = tx.objectStore(TTS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as TtsClipItem[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveTtsClip(clip: TtsClipItem): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TTS_STORE, 'readwrite');
    tx.objectStore(TTS_STORE).put(clip);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeTtsClip(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TTS_STORE, 'readwrite');
    tx.objectStore(TTS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function getStoredLanguage(): UiLanguage {
  try {
    const val = localStorage.getItem(PREF_LANG_KEY);
    return val === 'en' ? 'en' : 'th';
  } catch {
    return 'th';
  }
}

export function setStoredLanguage(lang: UiLanguage): void {
  try {
    localStorage.setItem(PREF_LANG_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

export function getStoredExportDefaults(): Omit<ExportOptions, 'documentTitle'> {
  try {
    const raw = localStorage.getItem(PREF_EXPORT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        includeTimestamps: Boolean(parsed.includeTimestamps ?? true),
        includeSpeakers: Boolean(parsed.includeSpeakers ?? true),
        includeSummary: Boolean(parsed.includeSummary ?? true),
        useProofreadText: Boolean(parsed.useProofreadText ?? true),
      };
    }
  } catch {
    // Ignore
  }
  return {
    includeTimestamps: true,
    includeSpeakers: true,
    includeSummary: true,
    useProofreadText: true,
  };
}

export function setStoredExportDefaults(
  opts: Omit<ExportOptions, 'documentTitle'>
): void {
  try {
    localStorage.setItem(PREF_EXPORT_KEY, JSON.stringify(opts));
  } catch {
    // Ignore
  }
}
