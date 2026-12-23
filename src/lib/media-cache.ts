// 图片缓存：登录态拉取 -> Blob 存 IndexedDB（App 私有存储）-> object URL 显示。
// 不生成公开图片 URL；断网时只读取已缓存缩略图/看过的原图。
import { api, ApiError } from '@/lib/api';
import { getCacheScope, emitCacheEvent } from '@/lib/local-cache';

export type MediaGroup = 'chat' | 'feed' | 'avatar' | 'other';

const CHAT_LIMIT = 300 * 1024 * 1024;
const FEED_LIMIT = 300 * 1024 * 1024;
const GLOBAL_LIMIT = 650 * 1024 * 1024;
const DB_NAME = 'puppy-local-v2';
const STORE = 'media';

interface MediaRecord {
  key: string;
  scope: string;
  path: string;
  group: MediaGroup;
  data: ArrayBuffer;
  mime: string;
  bytes: number;
  createdAt: number;
  lastAccess: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
const inFlight = new Map<string, Promise<string | null>>();

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined';
}

function openMediaDb(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = hasIndexedDb()
      ? new Promise((resolve) => {
          const request = indexedDB.open(DB_NAME, 1);
          request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains('responses')) {
              const store = database.createObjectStore('responses', { keyPath: 'key' });
              store.createIndex('by-scope', 'scope');
              store.createIndex('by-savedAt', 'savedAt');
            }
            if (!database.objectStoreNames.contains('media')) {
              const store = database.createObjectStore('media', { keyPath: 'key' });
              store.createIndex('by-scope', 'scope');
              store.createIndex('by-lastAccess', 'lastAccess');
              store.createIndex('by-group', 'group');
            }
            if (!database.objectStoreNames.contains('meta')) {
              database.createObjectStore('meta', { keyPath: 'key' });
            }
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
          request.onblocked = () => resolve(null);
        })
      : Promise.resolve(null);
  }
  return dbPromise;
}

function normalize(path: string) {
  return path.replace(/^https?:\/\/[^/]+/i, '');
}

export function mediaKey(path: string, scope = getCacheScope()) {
  return `${scope}:${normalize(path)}`;
}

function transaction<T>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let request: IDBRequest<T> | void;
    try {
      request = action(store);
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function getRecord(path: string): Promise<MediaRecord | null> {
  const database = await openMediaDb();
  if (!database) return null;
  const record = await transaction<MediaRecord | undefined>(database, 'readonly', (store) =>
    store.get(mediaKey(path)),
  );
  return record ?? null;
}

async function touch(record: MediaRecord) {
  const database = await openMediaDb();
  if (!database) return;
  await transaction(database, 'readwrite', (store) =>
    store.put({ ...record, lastAccess: Date.now() } satisfies MediaRecord),
  );
}

async function allRecords(scope = getCacheScope()): Promise<MediaRecord[]> {
  const database = await openMediaDb();
  if (!database) return [];
  return new Promise((resolve) => {
    const tx = database.transaction(STORE, 'readonly');
    const index = tx.objectStore(STORE).index('by-scope');
    const request = index.getAll(scope);
    request.onsuccess = () => resolve((request.result as MediaRecord[]) ?? []);
    request.onerror = () => resolve([]);
  });
}

async function deleteKeys(keys: string[]) {
  if (keys.length === 0) return;
  const database = await openMediaDb();
  if (!database) return;
  await transaction(database, 'readwrite', (store) => {
    for (const key of keys) store.delete(key);
  });
}

async function prune(scope: string, protectedKey: string) {
  const rows = (await allRecords(scope)).filter((row) => row.key !== protectedKey);
  const groupBytes = (group: MediaGroup) =>
    rows.filter((row) => row.group === group).reduce((sum, row) => sum + row.bytes, 0);
  const protectedRecord = await getRecordByKey(protectedKey);
  const protectedBytes = protectedRecord?.bytes ?? 0;
  let chatBytes = groupBytes('chat') + (protectedRecord?.group === 'chat' ? protectedBytes : 0);
  let feedBytes = groupBytes('feed') + (protectedRecord?.group === 'feed' ? protectedBytes : 0);
  let globalBytes = rows.reduce((sum, row) => sum + row.bytes, 0) + protectedBytes;
  const evicted: string[] = [];
  const sorted = [...rows].sort((a, b) => a.lastAccess - b.lastAccess);
  for (const row of sorted) {
    const overChat = row.group === 'chat' && chatBytes > CHAT_LIMIT;
    const overFeed = row.group === 'feed' && feedBytes > FEED_LIMIT;
    const overGlobal = globalBytes > GLOBAL_LIMIT;
    if (!overChat && !overFeed && !overGlobal) continue;
    evicted.push(row.key);
    globalBytes -= row.bytes;
    if (row.group === 'chat') chatBytes -= row.bytes;
    if (row.group === 'feed') feedBytes -= row.bytes;
  }
  await deleteKeys(evicted);
  if (evicted.length) emitCacheEvent('puppy:cache-updated');
}

async function getRecordByKey(key: string): Promise<MediaRecord | null> {
  const database = await openMediaDb();
  if (!database) return null;
  const record = await transaction<MediaRecord | undefined>(database, 'readonly', (store) => store.get(key));
  return record ?? null;
}

export async function putMediaBlob(path: string, group: MediaGroup, blob: Blob): Promise<void> {
  const database = await openMediaDb();
  if (!database) return;
  const scope = getCacheScope();
  const key = mediaKey(path, scope);
  const now = Date.now();
  // 存 ArrayBuffer 而不是 Blob：WebView 与 IndexedDB 之间更稳定，也避免部分环境克隆 Blob 丢字段。
  const data = await blob.arrayBuffer();
  const record: MediaRecord = {
    key,
    scope,
    path: normalize(path),
    group,
    data,
    mime: blob.type || 'application/octet-stream',
    bytes: data.byteLength,
    createdAt: now,
    lastAccess: now,
  };
  await transaction(database, 'readwrite', (store) => store.put(record));
  await prune(scope, key);
  emitCacheEvent('puppy:cache-updated');
}

export async function getCachedMediaBlob(path: string): Promise<Blob | null> {
  const record = await getRecord(path);
  if (!record) return null;
  void touch(record);
  return new Blob([record.data], { type: record.mime });
}

/** 拉取并缓存；同一路径并发只发一次请求。离线且没有缓存时返回 null。 */
export async function getMediaObjectUrl(
  path: string,
  group: MediaGroup,
  timeout?: number,
): Promise<string | null> {
  const cached = await getCachedMediaBlob(path);
  if (cached) return URL.createObjectURL(cached);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const existing = inFlight.get(path);
  if (existing) return existing;
  const task = (async () => {
    try {
      const blob = await api.getBlob(path, timeout);
      try {
        await putMediaBlob(path, group, blob);
      } catch {
        // 本地空间不够时仍然允许在线播放，不能因为缓存写入失败把已下载的视频判成加载失败。
      }
      return URL.createObjectURL(blob);
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) emitCacheEvent('puppy:offline');
      return null;
    } finally {
      inFlight.delete(path);
    }
  })();
  inFlight.set(path, task);
  return task;
}

export async function hasCachedMedia(path: string): Promise<boolean> {
  return Boolean(await getRecord(path));
}

export async function removeCachedMedia(path: string): Promise<void> {
  const database = await openMediaDb();
  if (!database) return;
  await transaction(database, 'readwrite', (store) => store.delete(mediaKey(path)));
  emitCacheEvent('puppy:cache-updated');
}

export interface IMediaStats {
  bytes: number;
  entries: number;
  chatBytes: number;
  feedBytes: number;
}

export async function getMediaStats(): Promise<IMediaStats> {
  const rows = await allRecords();
  return {
    entries: rows.length,
    bytes: rows.reduce((sum, row) => sum + row.bytes, 0),
    chatBytes: rows.filter((row) => row.group === 'chat').reduce((sum, row) => sum + row.bytes, 0),
    feedBytes: rows.filter((row) => row.group === 'feed').reduce((sum, row) => sum + row.bytes, 0),
  };
}

export async function clearMediaCache(group?: MediaGroup): Promise<void> {
  const rows = await allRecords();
  const keys = rows.filter((row) => !group || row.group === group).map((row) => row.key);
  await deleteKeys(keys);
  emitCacheEvent('puppy:cache-updated');
}

export async function resetMediaCacheConnection(): Promise<void> {
  if (dbPromise) {
    const database = await dbPromise;
    database?.close();
  }
  dbPromise = null;
  inFlight.clear();
}

export const MEDIA_LIMITS = {
  chat: CHAT_LIMIT,
  feed: FEED_LIMIT,
  global: GLOBAL_LIMIT,
};
