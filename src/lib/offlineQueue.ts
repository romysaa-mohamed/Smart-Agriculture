import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export type SyncCollection =
  | 'farms'
  | 'plots'
  | 'activities'
  | 'expenses'
  | 'consultations'
  | 'harvests';

export interface OfflineQueueItem {
  clientMutationId: string;
  collectionName: SyncCollection;
  docId: string;
  payload: Record<string, unknown>;
  createdAtMs: number;
  labelAr: string;
  status: 'pending' | 'failed';
  lastError?: string;
}

const QUEUE_KEY = 'ghars_offline_sync_queue_v1';
const STORAGE_WARN_BYTES = 95 * 1024 * 1024; // 100 MB budget warning threshold (AD-06 A4)

export function readOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeOfflineQueue(items: OfflineQueueItem[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent('ghars-queue-updated'));
  } catch (err) {
    console.error('تعذر حفظ الطابور المحلي:', err);
  }
}

export function enqueueOfflineMutation(
  collectionName: SyncCollection,
  docId: string,
  payload: Record<string, unknown>,
  labelAr: string
): OfflineQueueItem {
  const existing = readOfflineQueue();
  const clientMutationId = `${collectionName}_${docId}_${Date.now()}`;
  const deduped = existing.filter((i) => !(i.collectionName === collectionName && i.docId === docId));
  const item: OfflineQueueItem = {
    clientMutationId,
    collectionName,
    docId,
    payload: { ...payload, clientMutationId },
    createdAtMs: Date.now(),
    labelAr,
    status: 'pending',
  };
  writeOfflineQueue([...deduped, item]);
  return item;
}

export function getEstimatedStorageUsageMb(): { usedMb: number; isNearLimit: boolean } {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) {
        bytes += (k.length + (localStorage.getItem(k)?.length || 0)) * 2;
      }
    }
  } catch {
    bytes = 0;
  }
  return {
    usedMb: Number((bytes / (1024 * 1024)).toFixed(2)),
    isNearLimit: bytes > STORAGE_WARN_BYTES,
  };
}

export async function syncOfflineQueue(ownerId: string): Promise<{
  syncedCount: number;
  failedCount: number;
}> {
  const queue = readOfflineQueue();
  if (queue.length === 0 || !navigator.onLine) {
    return { syncedCount: 0, failedCount: queue.length };
  }

  let syncedCount = 0;
  const remaining: OfflineQueueItem[] = [];

  for (const item of queue) {
    try {
      const docRef = doc(db, item.collectionName, item.docId);
      const dataToWrite: Record<string, unknown> = {
        ...item.payload,
        ownerId,
        updatedAt: serverTimestamp(),
      };
      if (!dataToWrite.createdAt) {
        dataToWrite.createdAt = serverTimestamp();
      }
      await setDoc(docRef, dataToWrite, { merge: true });
      syncedCount++;
    } catch (err) {
      remaining.push({
        ...item,
        status: 'failed',
        lastError: err instanceof Error ? err.message : 'فشل الإرسال',
      });
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.WRITE, `${item.collectionName}/${item.docId}`);
      }
    }
  }

  writeOfflineQueue(remaining);
  return { syncedCount, failedCount: remaining.length };
}
