import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, Info, MessageCircle, Users } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import EmptyState from '@/components/common/EmptyState';
import DismissibleTip from '@/components/common/DismissibleTip';
import ChatView from '@/components/chat/ChatView';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/auth-context';
import { useNotifications } from '@/contexts/notification-context';
import { useConversations } from '@/hooks/useData';
import { formatRelativeTime } from '@/lib/time';

const avatarTones = [
  'bg-secondary text-secondary-foreground',
  'bg-tertiary-container text-on-tertiary-container',
  'bg-sky-container text-on-sky-container',
  'bg-blush-container text-on-blush-container',
  'bg-lemon-container text-on-lemon-container',
];

export default function OwnerChatPage() {
  const { user } = useAuth();
  const { views, loading, reload } = useConversations('owner', user?.id);
  const { unreadByConversation } = useNotifications();
  const [params] = useSearchParams();
  const [activeId, setActiveId] = useState<string | null>(() => params.get('conversation'));

  if (!user) return null;

  const active = views.find((view) => view.conversation.id === activeId);

  if (active) {
    return (
      <ChatView
        conversation={active.conversation}
        title={active.title}
        hint={active.hint}
        currentUser={user}
        peerId={active.peerId}
        blockedByMe={active.blockedByMe}
        blockedMe={active.blockedMe}
        onBack={() => setActiveId(null)}
        onBlockChanged={reload}
      />
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="聊天" description="团体频道与每只小狗的私聊" />

      <DismissibleTip id="owner-chat-group" icon={<Info className="h-4 w-4" aria-hidden="true" />}>
        <span className="font-extrabold text-on-surface">团体频道</span>
        是你和全部小狗的群聊：你发的消息、每只小狗发的消息，团体里所有人都能看到。想单独说话，就点下面某只小狗进入私聊。
      </DismissibleTip>

      {loading ? (
        <p className="px-1 py-4 text-sm font-medium text-on-surface-variant">加载中…</p>
      ) : views.length === 0 ? (
        <EmptyState
          icon={<MessageCircle className="h-5 w-5" aria-hidden="true" />}
          title="还没有可以聊天的地方"
          description="先绑定一只小狗，团体频道和私聊会自动出现。"
        />
      ) : (
        <ul className="space-y-3">
          {views.map((view, index) => {
            const isGroup = view.conversation.type === 'group';
            const unread = unreadByConversation[view.conversation.id];
            return (
              <li key={view.conversation.id}>
                <button
                  type="button"
                  className={`tap group relative flex w-full items-center gap-3 overflow-hidden rounded-[28px] p-4 text-left ${
                    isGroup
                      ? 'bg-primary text-on-primary shadow-[0_4px_0_rgba(62,31,14,0.12)]'
                      : 'border border-outline-variant/45 bg-surface-container-lowest text-on-surface shadow-[0_1px_2px_rgba(62,31,14,0.04)]'
                  }`}
                  onClick={() => setActiveId(view.conversation.id)}
                >
                  {isGroup ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="m3-sunburst pointer-events-none absolute -right-14 -top-16 h-48 w-48 text-brand-orange"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-16 -left-12 h-36 w-36 rounded-full bg-brand-orange/30"
                      />
                    </>
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full ${
                        index % 3 === 0
                          ? 'bg-primary-container/60'
                          : index % 3 === 1
                            ? 'bg-secondary-container/70'
                            : 'bg-tertiary-container/60'
                      }`}
                    />
                  )}

                  <span className="relative shrink-0">
                    {view.avatar ? (
                      <img
                        src={view.avatar}
                        alt=""
                        className="h-[52px] w-[52px] rounded-[18px] object-cover shadow-sm ring-2 ring-surface-container-lowest"
                      />
                    ) : (
                      <span
                        className={`flex h-[52px] w-[52px] items-center justify-center rounded-[18px] text-[20px] font-extrabold tracking-[-0.03em] ${
                          isGroup ? 'bg-on-primary/15 text-on-primary' : avatarTones[index % avatarTones.length]
                        }`}
                      >
                        {isGroup ? (
                          <Users className="h-6 w-6" strokeWidth={2.3} aria-hidden="true" />
                        ) : view.title.slice(0, 1) ? (
                          view.title.slice(0, 1)
                        ) : (
                          <MessageCircle className="h-5 w-5" aria-hidden="true" />
                        )}
                      </span>
                    )}
                  </span>

                  <span className="relative min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span
                        className={`min-w-0 truncate text-[17px] font-extrabold leading-tight tracking-[-0.02em] ${
                          isGroup ? 'text-on-primary' : 'text-on-surface'
                        }`}
                      >
                        {view.title}
                      </span>
                      {isGroup ? (
                        <Badge variant="secondary" className="shrink-0 border-transparent bg-on-primary/15 text-on-primary">
                          团体
                        </Badge>
                      ) : null}
                      {unread ? (
                        <span
                          className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold leading-none tabular-nums ${
                            isGroup ? 'bg-sun text-on-sun' : 'bg-primary text-on-primary'
                          }`}
                        >
                          {unread > 9 ? '9+' : unread}
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={`mt-1 block truncate text-xs font-medium ${
                        isGroup ? 'text-on-primary/80' : 'text-on-surface-variant'
                      }`}
                    >
                      {view.lastAt ? `最近消息 ${formatRelativeTime(view.lastAt)}` : view.hint}
                    </span>
                  </span>

                  <span
                    className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:translate-x-0.5 ${
                      isGroup ? 'bg-on-primary/15 text-on-primary' : 'bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    <ChevronRight className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mx-auto w-fit rounded-full bg-surface-container px-4 py-2 text-center text-xs font-bold text-on-surface-variant">
        团体里现在有 {views.filter((view) => view.conversation.type === 'dm').length} 只小狗。
      </p>
    </div>
  );
}
