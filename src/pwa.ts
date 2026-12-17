// Local Phone PWA Engine: IndexedDB Snapshot Storage, Wake Lock, Install Prompt & Resume Fast-Forward Catch-Up

export interface SavedBrainMeta {
  savedAt: number;
  tick: number;
  termCount: number;
  branchCount: number;
  worldString: string;
  byteLength: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
  released: boolean;
}

const DB_NAME = 'wave-cpu-pwa-v2';
const STORE_NAME = 'snapshots';
const SNAPSHOT_KEY = 'latest';

function openDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export class LocalPWAController {
  private deferredInstall: BeforeInstallPromptEvent | null = null;
  private wakeLock: WakeLockSentinelLike | null = null;
  private hiddenAt: number | null = null;

  wakeLockActive = false;
  autoCatchUp = true;
  lastSavedMeta: SavedBrainMeta | null = null;
  swRegistered = false;

  onInstallAvailable?: () => void;
  onResumeElapsed?: (elapsedSec: number) => void;

  init(): void {
    if (typeof window === 'undefined') return;

    // 1. Register Service Worker when served over http(s) for offline installable PWA
    if (
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ) {
      navigator.serviceWorker
        .register('./sw.js')
        .then(() => {
          this.swRegistered = true;
        })
        .catch(() => {
          this.swRegistered = false;
        });
    }

    // 2. Capture install prompt event
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstall = e as BeforeInstallPromptEvent;
      this.onInstallAvailable?.();
    });

    // 3. Detect background suspension & trigger fast-forward catch-up on resume!
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.hiddenAt = Date.now();
      } else if (document.visibilityState === 'visible' && this.hiddenAt !== null) {
        const elapsedSec = Math.max(0, (Date.now() - this.hiddenAt) / 1000);
        this.hiddenAt = null;
        if (this.autoCatchUp && elapsedSec >= 2) {
          this.onResumeElapsed?.(elapsedSec);
        }
        // Re-acquire wake lock if user enabled it
        if (this.wakeLockActive) {
          void this.setWakeLock(true);
        }
      }
    });
  }

  canPromptInstall(): boolean {
    return this.deferredInstall !== null;
  }

  async promptInstall(): Promise<'accepted' | 'dismissed' | 'manual'> {
    if (!this.deferredInstall) return 'manual';
    await this.deferredInstall.prompt();
    const res = await this.deferredInstall.userChoice;
    this.deferredInstall = null;
    return res.outcome;
  }

  async setWakeLock(on: boolean): Promise<boolean> {
    this.wakeLockActive = on;
    const nav = navigator as unknown as {
      wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
    };
    if (!on) {
      if (this.wakeLock && !this.wakeLock.released) {
        await this.wakeLock.release().catch(() => {});
      }
      this.wakeLock = null;
      return false;
    }
    if (!nav.wakeLock) {
      this.wakeLockActive = false;
      return false;
    }
    try {
      this.wakeLock = await nav.wakeLock.request('screen');
      return true;
    } catch {
      this.wakeLockActive = false;
      return false;
    }
  }

  async saveSnapshot(
    data: Uint8Array,
    tick: number,
    termCount: number,
    branchCount: number,
    worldString: string,
  ): Promise<SavedBrainMeta | null> {
    const meta: SavedBrainMeta = {
      savedAt: Date.now(),
      tick,
      termCount,
      branchCount,
      worldString,
      byteLength: data.byteLength,
    };
    this.lastSavedMeta = meta;

    const db = await openDB();
    if (!db) {
      // Fallback metadata in localStorage when IndexedDB is restricted in sandboxed iframes
      try {
        localStorage.setItem('wave_cpu_meta', JSON.stringify(meta));
      } catch {
        // ignore storage quota
      }
      return meta;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({ meta, data }, SNAPSHOT_KEY);
        tx.oncomplete = () => resolve(meta);
        tx.onerror = () => resolve(meta);
      } catch {
        resolve(meta);
      }
    });
  }

  async loadMeta(): Promise<SavedBrainMeta | null> {
    const db = await openDB();
    if (!db) {
      try {
        const raw = localStorage.getItem('wave_cpu_meta');
        if (raw) {
          this.lastSavedMeta = JSON.parse(raw) as SavedBrainMeta;
          return this.lastSavedMeta;
        }
      } catch {
        return null;
      }
      return null;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(SNAPSHOT_KEY);
        req.onsuccess = () => {
          const rec = req.result as { meta?: SavedBrainMeta } | undefined;
          this.lastSavedMeta = rec?.meta ?? null;
          resolve(this.lastSavedMeta);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
}
