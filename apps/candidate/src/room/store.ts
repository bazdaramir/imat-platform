/** A locally-held answer that the server may not have confirmed yet. */
export interface PendingAnswer {
  attemptId: string;
  examQuestionId: string;
  optionId: string | null;
  flagged: boolean;
  clientSeq: number;
}

/** Persistent queue so a closed tab / dead network never loses an answer (§3.4). */
export interface PendingStore {
  put(a: PendingAnswer): Promise<void>;
  /** Removes only when the stored entry still has this `clientSeq` (a newer edit must survive). */
  remove(attemptId: string, examQuestionId: string, clientSeq: number): Promise<void>;
  list(attemptId: string): Promise<PendingAnswer[]>;
}

export class MemoryStore implements PendingStore {
  private readonly rows = new Map<string, PendingAnswer>();
  private key = (a: string, q: string) => `${a}:${q}`;
  put(a: PendingAnswer) {
    this.rows.set(this.key(a.attemptId, a.examQuestionId), { ...a });
    return Promise.resolve();
  }
  remove(attemptId: string, examQuestionId: string, clientSeq: number) {
    const k = this.key(attemptId, examQuestionId);
    if (this.rows.get(k)?.clientSeq === clientSeq) this.rows.delete(k);
    return Promise.resolve();
  }
  list(attemptId: string) {
    return Promise.resolve([...this.rows.values()].filter((r) => r.attemptId === attemptId));
  }
}

const DB_NAME = 'imat-exam-room';
const STORE = 'pending';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: ['attemptId', 'examQuestionId'] });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        t.onerror = () => {
          db.close();
          reject(t.error);
        };
        t.onabort = () => {
          db.close();
          reject(t.error);
        };
      }),
  );
}

/** IndexedDB-backed queue; degrades to memory when IndexedDB is unavailable (private mode…). */
export class IdbStore implements PendingStore {
  private readonly fallback = new MemoryStore();
  private broken = typeof indexedDB === 'undefined';

  private async guard<T>(run: () => Promise<T>, fb: () => Promise<T>): Promise<T> {
    if (this.broken) return fb();
    try {
      return await run();
    } catch {
      this.broken = true;
      return fb();
    }
  }

  put(a: PendingAnswer) {
    return this.guard(
      () => tx('readwrite', (s) => s.put(a)).then(() => undefined),
      () => this.fallback.put(a),
    );
  }

  remove(attemptId: string, examQuestionId: string, clientSeq: number) {
    return this.guard(
      () =>
        open().then(
          (db) =>
            new Promise<void>((resolve, reject) => {
              const t = db.transaction(STORE, 'readwrite');
              const s = t.objectStore(STORE);
              const get = s.get([attemptId, examQuestionId]);
              get.onsuccess = () => {
                const row = get.result as PendingAnswer | undefined;
                if (row && row.clientSeq === clientSeq) s.delete([attemptId, examQuestionId]);
              };
              t.oncomplete = () => {
                db.close();
                resolve();
              };
              t.onerror = t.onabort = () => {
                db.close();
                reject(t.error);
              };
            }),
        ),
      () => this.fallback.remove(attemptId, examQuestionId, clientSeq),
    );
  }

  list(attemptId: string) {
    return this.guard(
      async () => {
        const all = await tx('readonly', (s) => s.getAll() as IDBRequest<PendingAnswer[]>);
        return all.filter((r) => r.attemptId === attemptId);
      },
      () => this.fallback.list(attemptId),
    );
  }
}
