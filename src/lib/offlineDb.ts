/**
 * Çevrimdışı mod için cihazdaki kayıt (IndexedDB): the last workspace copy of the signed-in account
 * and the changes made without a connection. Removed when the person signs out.
 */
const DB = 'lr-offline';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(undefined);
  return open().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req ? (req.result as T) : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

export const offlineGet = <T>(key: string) => run<T>('readonly', (s) => s.get(key)).catch(() => undefined);
export const offlineSet = (key: string, value: unknown) => run('readwrite', (s) => void s.put(value, key));
export const offlineDel = (key: string) => run('readwrite', (s) => void s.delete(key)).catch(() => undefined);
