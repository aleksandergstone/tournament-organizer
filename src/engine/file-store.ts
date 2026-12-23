// PDFs added to an event. They live in the browser's own database, not in the project:
// a few megabytes in every autosave and every undo step would make the whole app slow.
export const MAX_FILE = 8 * 1024 * 1024;

function run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('event-files', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode);
      const req = act(tx.objectStore('files'));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onabort = tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}
export const putFile = (id: string, file: Blob): Promise<unknown> => run('readwrite', s => s.put(file, id));
export const getFile = (id: string): Promise<Blob | null> => run<Blob | undefined>('readonly', s => s.get(id) as IDBRequest<Blob | undefined>).then(x => x ?? null);
