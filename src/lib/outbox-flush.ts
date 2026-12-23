// 把发件箱里的消息按顺序补发。服务端用 clientId 做幂等，超时重试不会重复。
import { isOffline } from '@/lib/api';
import { sendMessage } from '@/lib/repo/chat';
import {
  listOutboxForUser,
  removeOutbox,
  resetStuckOutbox,
  updateOutbox,
} from '@/lib/outbox';
import type { IMessage } from '@/lib/types';

const running = new Map<string, Promise<IMessage[]>>();

function announceSent(message: IMessage) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('puppy:message-sent', { detail: message }));
  }
}

async function flush(senderId: string): Promise<IMessage[]> {
  if (isOffline()) return [];
  await resetStuckOutbox(senderId);
  const items = await listOutboxForUser(senderId);
  const sent: IMessage[] = [];
  for (const item of items) {
    if (item.status !== 'pending') continue;
    await updateOutbox(item.id, {
      status: 'sending',
      attempts: item.attempts + 1,
      lastError: '',
    });
    const result = await sendMessage(
      item.conversationId,
      item.senderId,
      item.text,
      item.images,
      item.replyToId || undefined,
      item.id,
      item.videos ?? [],
    );
    if (result.ok && result.data) {
      sent.push(result.data);
      announceSent(result.data);
      await removeOutbox(item.id);
      continue;
    }
    if (result.status === 0) {
      // 网络又断了：保持待发送，下一次联网再试。
      await updateOutbox(item.id, {
        status: 'pending',
        lastError: result.message ?? '网络连接失败',
      });
      break;
    }
    await updateOutbox(item.id, {
      status: 'failed',
      lastError: result.message ?? '发送失败',
    });
  }
  return sent;
}

/** 同一账户同时只跑一个补发任务，避免重复发送。 */
export function flushOutbox(senderId: string): Promise<IMessage[]> {
  const existing = running.get(senderId);
  if (existing) return existing;
  const task = flush(senderId)
    .catch((error) => {
      console.error('[outbox] 补发失败', error);
      return [] as IMessage[];
    })
    .finally(() => running.delete(senderId));
  running.set(senderId, task);
  return task;
}
