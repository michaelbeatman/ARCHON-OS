/**
 * Uebergabe-Helfer fuer Android Share Target (IndexedDB-Einzelslot).
 * Der Service Worker (`sw-mobil.js`) legt geteilte Dateien/Links/Texte hier
 * ab; `SendenScreen` liest sie einmalig aus und leert den Slot sofort.
 */

const SHARE_DB_NAME = "archon-mobil-share";
const SHARE_STORE_NAME = "pending";
const SHARE_SLOT_KEY = "latest";

export interface SharedHandoffPayload {
  title: string;
  text: string;
  url: string;
  files: File[];
  receivedAt: number;
}

function openShareDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE_NAME)) {
        db.createObjectStore(SHARE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function extractUrlFromText(text: string): string {
  const match = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  return match ? match[0] : "";
}

export async function readAndClearSharedPayload(): Promise<SharedHandoffPayload | null> {
  if (typeof indexedDB === "undefined") return null;
  let db: IDBDatabase | null = null;
  try {
    db = await openShareDb();
    const raw = await new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
      const tx = db!.transaction(SHARE_STORE_NAME, "readwrite");
      const store = tx.objectStore(SHARE_STORE_NAME);
      const getReq = store.get(SHARE_SLOT_KEY);
      let value: Record<string, unknown> | undefined;
      getReq.onsuccess = () => {
        value = getReq.result as Record<string, unknown> | undefined;
        store.delete(SHARE_SLOT_KEY);
      };
      tx.oncomplete = () => resolve(value);
      tx.onerror = () => reject(tx.error);
    });
    if (!raw || typeof raw !== "object") return null;
    const title = String(raw.title || "").trim();
    const text = String(raw.text || "").trim();
    const directUrl = String(raw.url || "").trim();
    const url = directUrl || extractUrlFromText(text);
    const rawFiles = Array.isArray(raw.files) ? raw.files : [];
    const files: File[] = rawFiles.filter(
      (item): item is File => typeof File !== "undefined" && item instanceof File,
    );
    if (!title && !text && !url && files.length === 0) return null;
    return {
      title,
      text,
      url,
      files,
      receivedAt: typeof raw.receivedAt === "number" ? raw.receivedAt : Date.now(),
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}
