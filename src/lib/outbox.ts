// 离线发件箱：消息先落本机 IndexedDB，联网后按时间顺序补发。
// 和接口缓存分开存，清理聊天缓存时不会把还没发出去的消息删掉。
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { IMessage, IMessageReply } from '@/lib/types';

const DB_NAME = 'puppy-outbox-v1';
const DB_VERSION = 1;

export type OutboxStatus = 'pending' | 'sending' | 'failed';

export interface IOutboxItem {
  id: string;
  conversationId: string;
  senderId: string;
  senderNickname: string;
  senderAvatar: string;
  text: string;
  images: string[];
  /** 视频媒体地址；旧版本留在 IndexedDB 里的记录可能没有这个字段 */
  videos?: string[];
  replyToId: string;
  replyTo: IMessageReply | null;
  createdAt: string;
  updatedAt: string;
  status: OutboxStatus;
  attempts: number;
  lastError: string;
}

export interface IEnqueueOutboxInput {
  conversationId: string;
  senderId: string;
  senderNickname: string;
  senderAvatar?: string;
  text: string;
  images: string[];
  videos?: string[];
  replyToId?: string;
  replyTo?: IMessageReply | null;
  createdAt?: string;
}

interface OutboxSchema extends DBSchema {
  messages: {
    key: string;
    value: IOutboxItem;
    indexes: { 'by-conversation': string; 'by-sender': string; 'by-createdAt': string };
  };
}

let dbPromise: Promise<IDBPDatabase<OutboxSchema> | null> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise =
      typeof indexedDB === 'undefined'
        ? Promise.resolve(null)
        : openDB<OutboxSchema>(DB_NAME, DB_VERSION, {
            upgrade(database) {
              const store = database.createObjectStore('messages', { keyPath: 'id' });
              store.createIndex('by-conversation', 'conversationId');
              store.createIndex('by-sender', 'senderId');
              store.createIndex('by-createdAt', 'createdAt');
            },
          });
  }
  return dbPromise;
}

function emitChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('puppy:outbox-changed'));
}

export function newClientId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // 旧 WebView 回退到时间戳 + 随机数
  }
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function enqueueOutbox(input: IEnqueueOutboxInput): Promise<IOutboxItem> {
  const database = await db();
  const now = new Date().toISOString();
  const item: IOutboxItem = {
    id: newClientId(),
    conversationId: input.conversationId,
    senderId: input.senderId,
    senderNickname: input.senderNickname,
    senderAvatar: input.senderAvatar ?? '',
    text: input.text.trim(),
    images: input.images.slice(0, 3),
    videos: (input.videos ?? []).slice(0, 1),
    replyToId: input.replyToId ?? '',
    replyTo: input.replyTo ?? null,
    createdAt: input.createdAt ?? now,
    updatedAt: now,
    status: 'pending',
    attempts: 0,
    lastError: '',
  };
  if (!database) throw new Error('本机存储不可用，消息没有排队');
  await database.put('messages', item);
  emitChanged();
  return item;
}

export async function listOutboxForConversation(
  conversationId: string,
  senderId: string,
): Promise<IOutboxItem[]> {
  const database = await db();
  if (!database) return [];
  const rows = await database.getAllFromIndex('messages', 'by-conversation', conversationId);
  return rows
    .filter((row) => row.senderId === senderId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export async function listOutboxForUser(senderId: string): Promise<IOutboxItem[]> {
  const database = await db();
  if (!database) return [];
  const rows = await database.getAllFromIndex('messages', 'by-sender', senderId);
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export async function updateOutbox(
  id: string,
  patch: Partial<Pick<IOutboxItem, 'status' | 'attempts' | 'lastError'>>,
): Promise<void> {
  const database = await db();
  if (!database) return;
  const current = await database.get('messages', id);
  if (!current) return;
  await database.put('messages', {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  });
  emitChanged();
}

export async function removeOutbox(id: string): Promise<void> {
  const database = await db();
  if (!database) return;
  await database.delete('messages', id);
  emitChanged();
}

/** 测试或彻底退出时清空本机发件箱。 */
export async function clearOutbox(): Promise<void> {
  const database = await db();
  if (!database) return;
  await database.clear('messages');
  emitChanged();
}

/** 进程被杀时可能留下 sending，下一次启动把它们放回待发送。 */
export async function resetStuckOutbox(senderId: string): Promise<void> {
  const rows = await listOutboxForUser(senderId);
  await Promise.all(
    rows
      .filter((row) => row.status === 'sending')
      .map((row) => updateOutbox(row.id, { status: 'pending' })),
  );
}

export function outboxToMessage(item: IOutboxItem): IMessage {
  return {
    id: `local-${item.id}`,
    conversationId: item.conversationId,
    senderId: item.senderId,
    senderNickname: item.senderNickname,
    senderAvatar: item.senderAvatar,
    text: item.text,
    images: item.images,
    imageThumbs: [],
    videos: item.videos ?? [],
    replyTo: item.replyTo,
    clientId: item.id,
    createdAt: item.createdAt,
    deleted: false,
  };
}

/** 测试用：清空并重置连接，避免用例之间互相污染。 */
export async function resetOutboxStore(): Promise<void> {
  if (dbPromise) {
    const database = await dbPromise;
    database?.close();
  }
  dbPromise = null;
}
