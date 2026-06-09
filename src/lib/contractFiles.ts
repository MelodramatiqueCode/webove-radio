const DB_NAME = "webove-radio";
const STORE = "contract-pdfs";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
  });
}

function contractKey(userId: string, kind: string): string {
  return `${userId}:${kind}`;
}

export async function saveContractPdfLocal(
  userId: string,
  kind: string,
  file: File,
): Promise<void> {
  const db = await openDb();
  const buffer = await file.arrayBuffer();
  const payload = {
    fileName: file.name,
    mimeType: file.type || "application/pdf",
    data: buffer,
    updatedAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore(STORE).put(payload, contractKey(userId, kind));
  });
  db.close();
}

export async function getContractPdfLocal(
  userId: string,
  kind: string,
): Promise<{ blob: Blob; fileName: string } | null> {
  const db = await openDb();
  const record = await new Promise<{
    fileName: string;
    mimeType: string;
    data: ArrayBuffer;
  } | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    tx.onerror = () => reject(tx.error);
    const req = tx.objectStore(STORE).get(contractKey(userId, kind));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  db.close();

  if (!record) return null;
  return {
    blob: new Blob([record.data], { type: record.mimeType }),
    fileName: record.fileName,
  };
}

export async function hasContractPdfLocal(
  userId: string,
  kind: string,
): Promise<boolean> {
  const file = await getContractPdfLocal(userId, kind);
  return file !== null;
}

export async function downloadContractPdfLocal(
  userId: string,
  kind: string,
): Promise<void> {
  const file = await getContractPdfLocal(userId, kind);
  if (!file) return;
  const url = URL.createObjectURL(file.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.fileName;
  a.click();
  URL.revokeObjectURL(url);
}
