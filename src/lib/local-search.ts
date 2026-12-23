import { listCachedResponses } from '@/lib/local-cache';
import type { IComment, IMessage, IPost, IPuppyStatus } from '@/lib/types';
import type { IConversationView } from '@/lib/repo/chat';

export type SearchKind = 'chat' | 'post' | 'comment' | 'status' | 'conversation';

export interface ILocalSearchResult {
  id: string;
  kind: SearchKind;
  title: string;
  snippet: string;
  path: string;
  at?: string;
}

function match(query: string, ...values: string[]) {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return values.some((value) => value.toLowerCase().includes(q));
}

function snippet(text: string, query: string, max = 90) {
  const source = text.replace(/\s+/g, ' ').trim();
  if (source.length <= max) return source;
  const index = source.toLowerCase().indexOf(query.toLowerCase());
  if (index <= 0) return `${source.slice(0, max)}…`;
  const start = Math.max(0, index - Math.floor(max / 3));
  return `${start > 0 ? '…' : ''}${source.slice(start, start + max)}…`;
}

/** 只搜索本地已缓存内容，不发网络请求；断网也能用。 */
export async function searchLocal(
  query: string,
  role: 'owner' | 'puppy',
): Promise<ILocalSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const rows = await listCachedResponses();
  const results = new Map<string, ILocalSearchResult>();
  const feedPath = role === 'owner' ? '/owner/feed' : '/puppy/feed';
  const chatPath = role === 'owner' ? '/owner/chat' : '/puppy/chat';
  const homePath = role === 'owner' ? '/owner' : '/puppy';

  const add = (result: ILocalSearchResult) => {
    const key = `${result.kind}:${result.id}:${result.snippet}`;
    if (!results.has(key)) results.set(key, result);
  };

  for (const row of rows) {
    const data = row.data as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') continue;

    if (Array.isArray(data.messages)) {
      for (const message of data.messages as IMessage[]) {
        if (message.deleted) continue;
        if (!match(q, message.text, message.senderNickname)) continue;
        add({
          id: message.id,
          kind: 'chat',
          title: message.senderNickname,
          snippet: snippet(message.text || ((message.videos?.length ?? 0) > 0 ? '[视频]' : '[图片]'), q),
          path: `${chatPath}?conversation=${encodeURIComponent(message.conversationId)}`,
          at: message.createdAt,
        });
      }
    }

    if (Array.isArray(data.posts)) {
      for (const post of data.posts as IPost[]) {
        if (!match(q, post.text, post.authorNickname)) continue;
        add({
          id: post.id,
          kind: 'post',
          title: post.authorNickname,
          snippet: snippet(post.text || '[图片动态]', q),
          path: feedPath,
          at: post.createdAt,
        });
      }
    }

    if (Array.isArray(data.comments)) {
      for (const comment of data.comments as IComment[]) {
        if (comment.deleted || !match(q, comment.text, comment.authorNickname)) continue;
        add({
          id: comment.id,
          kind: 'comment',
          title: `${comment.authorNickname} 的评论`,
          snippet: snippet(comment.text, q),
          path: feedPath,
          at: comment.createdAt,
        });
      }
    }

    if (Array.isArray(data.statuses)) {
      for (const status of data.statuses as IPuppyStatus[]) {
        if (!match(q, status.text)) continue;
        add({
          id: status.id,
          kind: 'status',
          title: '状态',
          snippet: snippet(status.text, q),
          path: homePath,
          at: status.createdAt,
        });
      }
    }

    if (Array.isArray(data.views)) {
      for (const view of data.views as IConversationView[]) {
        if (!match(q, view.title, view.hint)) continue;
        add({
          id: view.conversation.id,
          kind: 'conversation',
          title: view.title,
          snippet: snippet(view.hint, q),
          path: `${chatPath}?conversation=${encodeURIComponent(view.conversation.id)}`,
        });
      }
    }
  }

  return [...results.values()]
    .sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')))
    .slice(0, 50);
}

export const SEARCH_KIND_LABEL: Record<SearchKind, string> = {
  chat: '聊天',
  post: '动态',
  comment: '评论',
  status: '状态',
  conversation: '会话',
};
