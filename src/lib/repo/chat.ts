import { api, ApiError, errorMessage } from '@/lib/api';
import { notifyDataChanged } from '@/lib/live';
import { validateMessageContent } from '@/lib/rules';
import type { IConversation, IMessage } from '@/lib/types';

// EXPORTS: IConversationView, ISendResult, ensureGroupConversation, ensureDmConversation,
//          listConversationsForOwner, listConversationsForPuppy, canAccessConversation,
//          listMessages, sendMessage, deleteMessage

export interface IConversationView {
  conversation: IConversation;
  title: string;
  hint: string;
  /** 对方头像（私聊时），团体频道为空 */
  avatar?: string;
  /** 最后一条消息时间，用于排序；没有消息时为空 */
  lastAt?: string;
  /** 私聊对方 id，团体频道为空 */
  peerId?: string;
  /** 当前用户拉黑了对方 */
  blockedByMe?: boolean;
  /** 对方拉黑了当前用户 */
  blockedMe?: boolean;
}

export interface ISendResult {
  ok: boolean;
  message?: string;
  data?: IMessage;
  /** 0 表示网络/超时，页面据此决定继续排队还是标记失败 */
  status?: number;
}

export interface IMessagePage {
  messages: IMessage[];
  hasMore: boolean;
  nextBefore: string;
  nextAfter: string;
}

export interface IListMessagesOptions {
  limit?: number;
  before?: string;
  after?: string;
}

async function conversations(): Promise<IConversationView[]> {
  try {
    const data = await api.get<{ views: IConversationView[] }>('/api/conversations');
    return data.views;
  } catch {
    return [];
  }
}

/** 会话由服务端在绑定成功时创建，前端只读 */
export async function ensureGroupConversation(_ownerId: string): Promise<IConversation> {
  const views = await conversations();
  const group = views.find((view) => view.conversation.type === 'group');
  if (!group) throw new Error('团体频道还没有创建');
  return group.conversation;
}

export async function ensureDmConversation(
  _ownerId: string,
  _puppyId: string,
): Promise<IConversation> {
  const views = await conversations();
  const dm = views.find((view) => view.conversation.type === 'dm');
  if (!dm) throw new Error('私聊还没有创建');
  return dm.conversation;
}

/** 主人的会话：团体频道 + 每只小狗的私聊 */
export async function listConversationsForOwner(_ownerId: string): Promise<IConversationView[]> {
  return conversations();
}

export async function listConversationsForPuppy(_puppyId: string): Promise<IConversationView[]> {
  return conversations();
}

export async function canAccessConversation(
  _userId: string,
  _conversation: IConversation,
): Promise<boolean> {
  return true;
}

export async function listMessages(
  conversationId: string,
  options: IListMessagesOptions = {},
): Promise<IMessagePage> {
  const params = new URLSearchParams();
  if (options.limit) params.set('limit', String(options.limit));
  if (options.before) params.set('before', options.before);
  if (options.after) params.set('after', options.after);
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  const data = await api.get<IMessagePage>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`,
  );
  return {
    messages: Array.isArray(data.messages) ? data.messages : [],
    hasMore: Boolean(data.hasMore),
    nextBefore: data.nextBefore ?? '',
    nextAfter: data.nextAfter ?? '',
  };
}

export async function sendMessage(
  conversationId: string,
  _senderId: string,
  text: string,
  images: string[],
  replyToId?: string,
  clientId?: string,
  videos: string[] = [],
): Promise<ISendResult> {
  const contentError = validateMessageContent(text, images, videos);
  if (contentError) return { ok: false, message: contentError, status: 400 };

  try {
    const data = await api.post<{ message: IMessage }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        text,
        images,
        videos,
        ...(replyToId ? { replyToId } : {}),
        ...(clientId ? { clientId } : {}),
      },
    );
    notifyDataChanged();
    return { ok: true, data: data.message };
  } catch (error) {
    return {
      ok: false,
      message: errorMessage(error),
      status: error instanceof ApiError ? error.status : 0,
    };
  }
}

export async function deleteMessage(messageId: string, _userId: string): Promise<ISendResult> {
  try {
    await api.del(`/api/messages/${encodeURIComponent(messageId)}`);
    notifyDataChanged();
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return { ok: false, message: '只能删除自己发的消息' };
    }
    return { ok: false, message: errorMessage(error) };
  }
}
