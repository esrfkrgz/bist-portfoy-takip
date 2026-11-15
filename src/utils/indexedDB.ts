// IndexedDB tabanlı güvenli, kalıcı yerel veritabanı.
// localStorage silinse bile verilerin kaybolmamasını sağlar.
// Kotasız/geniş depolama ve otomatik anlık görüntü (snapshot) yedekleme desteği sunar.

import { PortfolioData, WatchItem, NotesMap } from '../types';

const DB_NAME = 'BistPortfolioDB';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDatabase(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.reject(new Error('IndexedDB bu ortamda desteklenmiyor'));
  }

  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = (e) => {
        const db = req.result;
        if (!db.objectStoreNames.contains('portfolio')) {
          db.createObjectStore('portfolio');
        }
        if (!db.objectStoreNames.contains('watchlist')) {
          db.createObjectStore('watchlist');
        }
        if (!db.objectStoreNames.contains('notes')) {
          db.createObjectStore('notes');
        }
        if (!db.objectStoreNames.contains('snapshots')) {
          const store = db.createObjectStore('snapshots', { keyPath: 'id' });
          store.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  return dbPromise;
}

export async function savePortfolioToIDB(data: PortfolioData): Promise<void> {
  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('portfolio', 'readwrite');
      const store = tx.objectStore('portfolio');
      const req = store.put(data, 'current');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB savePortfolio error:', err);
  }
}

export async function getPortfolioFromIDB(): Promise<PortfolioData | null> {
  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('portfolio', 'readonly');
      const store = tx.objectStore('portfolio');
      const req = store.get('current');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB getPortfolio error:', err);
    return null;
  }
}

export async function saveWatchlistToIDB(items: WatchItem[]): Promise<void> {
  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('watchlist', 'readwrite');
      const store = tx.objectStore('watchlist');
      const req = store.put(items, 'current');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB saveWatchlist error:', err);
  }
}

export async function getWatchlistFromIDB(): Promise<WatchItem[] | null> {
  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('watchlist', 'readonly');
      const store = tx.objectStore('watchlist');
      const req = store.get('current');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB getWatchlist error:', err);
    return null;
  }
}

export async function saveNotesToIDB(notes: NotesMap): Promise<void> {
  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('notes', 'readwrite');
      const store = tx.objectStore('notes');
      const req = store.put(notes, 'current');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB saveNotes error:', err);
  }
}

export async function getNotesFromIDB(): Promise<NotesMap | null> {
  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('notes', 'readonly');
      const store = tx.objectStore('notes');
      const req = store.get('current');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB getNotes error:', err);
    return null;
  }
}

export interface PortfolioSnapshot {
  id: string;
  timestamp: number;
  note: string;
  data: PortfolioData;
}

// Otomatik geri dönüş (Rollback) snapshot'ı oluşturur (en fazla son 15 snapshot tutar)
export async function createPortfolioSnapshot(data: PortfolioData, note = 'Otomatik yedek'): Promise<void> {
  try {
    const db = await openDatabase();
    const snapshot: PortfolioSnapshot = {
      id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      note,
      data,
    };

    return new Promise((resolve) => {
      const tx = db.transaction('snapshots', 'readwrite');
      const store = tx.objectStore('snapshots');
      store.put(snapshot);

      // Temizlik: 15'ten fazlaysa en eskileri temizle
      const countReq = store.count();
      countReq.onsuccess = () => {
        if (countReq.result > 15) {
          const index = store.index('timestamp');
          const cursorReq = index.openCursor();
          let deleted = 0;
          const toDelete = countReq.result - 15;
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (cursor && deleted < toDelete) {
              store.delete(cursor.primaryKey);
              deleted++;
              cursor.continue();
            }
          };
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (err) {
    console.warn('Snapshot error:', err);
  }
}
