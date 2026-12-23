import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, ImageIcon, Quote, Send, ShieldOff, Users, X } from 'lucide-react';
import ImagePicker from '@/components/common/ImagePicker';
import ImageViewer from '@/components/common/ImageViewer';
import MediaImage from '@/components/common/MediaImage';
import EmptyState from '@/components/common/EmptyState';
import MessageActionSheet from '@/components/chat/MessageActionSheet';
import SafetyMenu from '@/components/safety/SafetyMenu';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useMessages } from '@/hooks/useData';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { deleteMessage } from '@/lib/repo/chat';
import {
  enqueueOutbox,
  listOutboxForConversation,
  outboxToMessage,
  removeOutbox,
  updateOutbox,
  type IOutboxItem,
} from '@/lib/outbox';
import { flushOutbox } from '@/lib/outbox-flush';
import { unblockUser } from '@/lib/repo/safety';
import { canModerate } from '@/lib/rules';
import { formatDateTime } from '@/lib/time';
import { useNotifications } from '@/contexts/notification-context';
import type { IConversation, IMessage, IMessageReply, IUser } from '@/lib/types';

type DisplayMessage = IMessage & {
  outboxId?: string;
  outboxStatus?: IOutboxItem['status'];
  outboxError?: string;
};

interface ChatViewProps {
  conversation: IConversation;
  title: string;
  hint: string;
  currentUser: IUser;
  peerId?: string;
  blockedByMe?: boolean;
  blockedMe?: boolean;
  onBack: () => void;
  onBlockChanged?: () => void;
}

const AVATAR_TONES = [
  'bg-secondary text-secondary-foreground',
  'bg-tertiary-container text-on-tertiary-container',
  'bg-sky-container text-on-sky-container',
  'bg-blush-container text-on-blush-container',
  'bg-lemon-container text-on-lemon-container',
];

function avatarTone(seed: string) {
  let sum = 0;
  for (let index = 0; index < seed.length; index += 1) {
    sum = (sum + seed.charCodeAt(index)) % 997;
  }
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

function QuotedMessage({
  message,
  mine,
  onJump,
}: {
  message: IMessage;
  mine: boolean;
  onJump: (id: string) => void;
}) {
  const reply = message.replyTo;
  if (!reply) return null;
  const deleted = Boolean(reply.deleted);
  const label = deleted ? '原消息已删除' : reply.text.trim() || (reply.image ? '[图片]' : '');
  const thumb = !deleted && reply.image ? reply.thumb : '';

  return (
    <button
      type="button"
      aria-label={`引用 ${reply.senderNickname}：${label}`}
      onClick={() => onJump(reply.id)}
      className={`tap mb-2 flex w-full items-center gap-2 rounded-[14px] bg-secondary-container px-2.5 py-2 text-left text-on-secondary-container ${
        mine ? 'shadow-[0_1px_0_rgba(58,11,0,0.16)]' : 'shadow-[0_1px_2px_rgba(62,31,14,0.06)]'
      }`}
    >
      {thumb ? (
        <MediaImage src={thumb} group="chat" alt="" className="h-9 w-9 shrink-0 rounded-[10px] object-cover" />
      ) : reply.image && !deleted ? (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-on-secondary-container/10">
          <ImageIcon className="h-4 w-4 opacity-70" aria-hidden="true" />
        </span>
      ) : (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-on-secondary-container/10">
          <Quote className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[10.5px] font-bold text-on-secondary-container/70">
          {reply.senderNickname}
        </span>
        <span className="block truncate text-[12px] font-semibold leading-snug">
          {label}
        </span>
      </span>
    </button>
  );
}

export default function ChatView({
  conversation,
  title,
  hint,
  currentUser,
  peerId,
  blockedByMe = false,
  blockedMe = false,
  onBack,
  onBlockChanged,
}: ChatViewProps) {
  const {
    messages,
    loading,
    error: loadError,
    hasMore,
    loadingOlder,
    loadOlder,
    appendMessage,
    markDeleted,
    reload,
  } = useMessages(conversation.id);
  const { markConversationRead, setActiveConversation } = useNotifications();
  const [text, setText] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [outbox, setOutbox] = useState<IOutboxItem[]>([]);
  const [actionMessage, setActionMessage] = useState<IMessage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [unblocking, setUnblocking] = useState(false);
  const [viewer, setViewer] = useState<{ images: string[]; thumbs?: string[]; index: number } | null>(null);
  const [replyTo, setReplyTo] = useState<IMessage | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const { online } = useNetworkStatus();
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const longPressTimer = useRef<number | null>(null);
  const longPressOrigin = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const nearBottom = useRef(true);

  const refreshOutbox = useCallback(async () => {
    const rows = await listOutboxForConversation(conversation.id, currentUser.id);
    setOutbox(rows);
  }, [conversation.id, currentUser.id]);

  const displayMessages = useMemo<DisplayMessage[]>(() => {
    const serverClientIds = new Set(messages.map((message) => message.clientId).filter(Boolean));
    const pending = outbox
      .filter((item) => !serverClientIds.has(item.id))
      .map((item) => ({
        ...outboxToMessage(item),
        outboxId: item.id,
        outboxStatus: item.status,
        outboxError: item.lastError,
      }));
    return [...messages, ...pending].sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  }, [messages, outbox]);

  // 键盘弹出时 visualViewport 会变矮；显式跟随它，避免输入框被键盘盖住。
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => {
      setViewportHeight(Math.round(viewport?.height ?? window.innerHeight));
      if (document.activeElement === textareaRef.current) {
        window.requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ block: 'end' }));
      }
    };
    update();
    window.addEventListener('resize', update);
    viewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      viewport?.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    if (!replyTo) return;
    textareaRef.current?.focus();
  }, [replyTo]);

  // 进入会话即视为已读；离开后通知系统恢复
  useEffect(() => {
    setActiveConversation(conversation.id);
    void markConversationRead(conversation.id);
    return () => setActiveConversation(null);
  }, [conversation.id, markConversationRead, setActiveConversation]);

  useEffect(() => {
    nearBottom.current = true;
  }, [conversation.id]);

  // 安卓返回先关闭全屏聊天，而不是直接退回角色主页。
  useEffect(() => {
    const handleBack = (event: Event) => {
      event.preventDefault();
      onBack();
    };
    window.addEventListener('puppy:back', handleBack);
    return () => window.removeEventListener('puppy:back', handleBack);
  }, [onBack]);

  useEffect(() => {
    let alive = true;
    const run = () => {
      if (alive) void refreshOutbox();
    };
    queueMicrotask(run);
    window.addEventListener('puppy:outbox-changed', run);
    return () => {
      alive = false;
      window.removeEventListener('puppy:outbox-changed', run);
    };
  }, [refreshOutbox]);

  useEffect(() => {
    if (!online) return;
    let cancelled = false;
    void (async () => {
      const sent = await flushOutbox(currentUser.id);
      if (!cancelled) sent.forEach(appendMessage);
      await refreshOutbox();
    })();
    return () => {
      cancelled = true;
    };
  }, [online, currentUser.id, appendMessage, refreshOutbox]);

  // 任何一处补发成功后都通知当前聊天页，避免多个补发任务抢跑导致消息短暂消失。
  useEffect(() => {
    const handleSent = (event: Event) => {
      const message = (event as CustomEvent<IMessage>).detail;
      if (message?.conversationId === conversation.id) appendMessage(message);
    };
    window.addEventListener('puppy:message-sent', handleSent);
    return () => window.removeEventListener('puppy:message-sent', handleSent);
  }, [appendMessage, conversation.id]);

  useEffect(() => {
    if (loading) return;
    void markConversationRead(conversation.id);
  }, [conversation.id, loading, messages.length, markConversationRead]);

  useEffect(() => {
    if (loading || displayMessages.length === 0) return;
    if (nearBottom.current) {
      window.requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ block: 'end' }));
    }
  }, [displayMessages.length, loading]);

  const handleScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
  };

  const handleLoadOlder = async () => {
    const element = scrollRef.current;
    const previousHeight = element?.scrollHeight ?? 0;
    const previousTop = element?.scrollTop ?? 0;
    await loadOlder();
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (!element) return;
        element.scrollTop = element.scrollHeight - previousHeight + previousTop;
      });
    });
  };

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const content = text.trim();
    if (!content && images.length === 0) return;
    setError('');
    setSending(true);
    try {
      const replySnapshot: IMessageReply | null = replyTo
        ? {
            id: replyTo.id,
            senderNickname: replyTo.senderNickname,
            text: replyTo.text,
            image: replyTo.images.length > 0,
            thumb: replyTo.imageThumbs?.[0] ?? replyTo.images[0] ?? '',
            deleted: false,
          }
        : null;
      await enqueueOutbox({
        conversationId: conversation.id,
        senderId: currentUser.id,
        senderNickname: currentUser.nickname,
        senderAvatar: currentUser.avatar,
        text: content,
        images,
        replyToId: replyTo?.id,
        replyTo: replySnapshot,
      });
      setText('');
      setImages([]);
      setReplyTo(null);
      await refreshOutbox();
      if (online) {
        const sent = await flushOutbox(currentUser.id);
        sent.forEach(appendMessage);
        await refreshOutbox();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '消息没有排进发件箱');
    } finally {
      setSending(false);
    }
  };

  const startQuote = (message: IMessage) => {
    if (message.deleted) return;
    setError('');
    setReplyTo(message);
  };

  const clearLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressOrigin.current = null;
  };

  const beginLongPress = (message: IMessage, event: ReactPointerEvent<HTMLElement>) => {
    if (message.deleted) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    clearLongPress();
    longPressOrigin.current = { x: event.clientX, y: event.clientY };
    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null;
      suppressClick.current = true;
      setActionMessage(message);
      navigator.vibrate?.(12);
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 700);
    }, 430);
  };

  const moveLongPress = (event: ReactPointerEvent<HTMLElement>) => {
    const origin = longPressOrigin.current;
    if (!origin) return;
    if (Math.abs(event.clientX - origin.x) > 10 || Math.abs(event.clientY - origin.y) > 10) {
      clearLongPress();
    }
  };

  useEffect(() => () => clearLongPress(), []);

  const jumpToMessage = (messageId: string) => {
    const target = document.getElementById(`message-${messageId}`);
    if (!target) {
      toast.info('原消息不在当前会话里');
      return;
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightId(messageId);
    window.setTimeout(() => setHighlightId((current) => (current === messageId ? null : current)), 1400);
  };

  const handleDelete = (message: IMessage) => {
    setDeleteTarget(message);
  };

  const canDeleteMessage = (message: IMessage) =>
    !message.id.startsWith('local-') &&
    !message.deleted &&
    canModerate(
      { id: currentUser.id, role: currentUser.role },
      message.senderId,
      conversation.ownerId,
    );

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    const result = await deleteMessage(deleteTarget.id, currentUser.id);
    setDeleting(false);
    if (result.ok === false) {
      toast.error(result.message ?? '删除失败');
      return;
    }
    markDeleted(deleteTarget.id);
    setDeleteTarget(null);
    toast.success('已删除');
  };

  const handleRetryOutbox = async (id: string) => {
    setError('');
    await updateOutbox(id, { status: 'pending', lastError: '' });
    if (online) {
      const sent = await flushOutbox(currentUser.id);
      sent.forEach(appendMessage);
    }
    await refreshOutbox();
  };

  const handleCancelOutbox = async (id: string) => {
    await removeOutbox(id);
    await refreshOutbox();
  };

  const handleUnblock = async () => {
    if (!peerId || unblocking) return;
    setUnblocking(true);
    const result = await unblockUser(peerId);
    setUnblocking(false);
    if (!result.ok) {
      toast.error(result.message ?? '解除失败');
      return;
    }
    toast.success('已解除拉黑');
    onBlockChanged?.();
  };

  return createPortal(
    <div
      className="fixed inset-x-0 top-0 z-50 flex min-h-0 flex-col overflow-hidden bg-surface text-on-surface"
      style={{ height: viewportHeight ? `${viewportHeight}px` : '100dvh' }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-64 overflow-hidden">
        <span className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-primary-container/80" />
        <span className="absolute -left-20 top-28 h-44 w-44 rounded-[44%] bg-secondary-container/70" />
      </div>

      <header className="safe-top relative z-10 shrink-0 px-3 pb-2 pt-1.5">
        <div className="flex items-center gap-2.5 rounded-[26px] border border-outline-variant/45 bg-surface-container-lowest/95 p-2 shadow-[0_2px_0_rgba(62,31,14,0.04)]">
          <Button
            size="icon"
            variant="ghost"
            aria-label="返回会话列表"
            onClick={onBack}
            className="h-11 w-11 shrink-0 rounded-full bg-surface-container-high text-on-surface hover:bg-surface-container-highest"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Button>

          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[16px] bg-primary-container text-on-primary-container">
            <span aria-hidden="true" className="m3-sunburst absolute -right-3 -top-3 h-12 w-12 text-brand-orange" />
            {conversation.type === 'group' ? (
              <Users className="relative h-[22px] w-[22px]" strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <span className="relative text-[18px] font-extrabold tracking-[-0.03em]">{title.slice(0, 1)}</span>
            )}
            <span
              aria-hidden="true"
              className="absolute bottom-1 right-1 h-2.5 w-2.5 rounded-full bg-tertiary ring-2 ring-primary-container"
            />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {peerId ? (
                <Link
                  to={`/users/${peerId}`}
                  className="block min-w-0 truncate text-[18px] font-extrabold leading-tight tracking-[-0.025em] text-on-surface"
                >
                  {title}
                </Link>
              ) : (
                <h2 className="min-w-0 truncate text-[18px] font-extrabold leading-tight tracking-[-0.025em] text-on-surface">
                  {title}
                </h2>
              )}
              {conversation.type === 'group' ? (
                <Badge variant="secondary" className="shrink-0 gap-1 rounded-full px-2 py-1 text-[10px]">
                  <Users className="h-2.5 w-2.5" aria-hidden="true" />
                  全员
                </Badge>
              ) : null}
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-on-surface-variant">
              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-tertiary" />
              <span className="truncate">{hint}</span>
            </p>
          </div>

          {peerId ? (
            <SafetyMenu
              reportTarget={{
                type: 'user',
                id: peerId,
                label: title,
              }}
              blockUserId={blockedByMe ? undefined : peerId}
              blockNickname={title}
              onBlocked={onBlockChanged}
              triggerClassName="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            />
          ) : null}
        </div>
      </header>

      {blockedByMe || blockedMe ? (
        <div className="relative z-10 mx-3 mb-1 shrink-0">
          <div className="flex items-center gap-3 rounded-[22px] bg-lemon-container px-3.5 py-2.5 text-xs leading-relaxed text-on-lemon-container">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-on-lemon-container/10">
              <ShieldOff className="h-4 w-4" strokeWidth={2.3} aria-hidden="true" />
            </span>
            {blockedByMe ? (
              <div className="flex min-w-0 flex-1 items-center justify-between gap-2.5">
                <span className="font-semibold">你已拉黑对方，当前不能发新消息。</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 min-h-9 shrink-0 rounded-full border-transparent bg-surface-container-lowest px-3.5 text-xs font-extrabold text-on-lemon-container shadow-sm hover:bg-surface-container-lowest/85"
                  disabled={unblocking}
                  onClick={() => void handleUnblock()}
                >
                  <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                  {unblocking ? '处理中…' : '解除拉黑'}
                </Button>
              </div>
            ) : (
              <span className="min-w-0 flex-1 font-semibold">对方已把你拉黑，暂时不能发新消息。</span>
            )}
          </div>
        </div>
      ) : null}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative z-10 min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3.5 py-3.5"
      >
        {loading && displayMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2.5 py-12">
            <span className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 animate-bounce rounded-full bg-primary [animation-delay:-0.3s]" />
              <span className="h-2.5 w-2.5 animate-bounce rounded-full bg-brand-orange [animation-delay:-0.15s]" />
              <span className="h-2.5 w-2.5 animate-bounce rounded-full bg-secondary" />
            </span>
            <p className="text-sm font-semibold text-on-surface-variant">加载中…</p>
          </div>
        ) : displayMessages.length === 0 ? (
          <EmptyState
            icon={<Send className="h-5 w-5" aria-hidden="true" />}
            title={loadError ? '暂时连不上服务器' : '还没有消息'}
            description={loadError || '说点什么，让这里热闹起来。'}
          />
        ) : (
          <>
            {hasMore ? (
              <div className="flex justify-center pb-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 min-h-9 rounded-full border-outline-variant/60 bg-surface-container-lowest px-4 text-xs font-extrabold text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlder()}
                >
                  {loadingOlder ? '加载中…' : '加载更早的消息'}
                </Button>
              </div>
            ) : null}
            {displayMessages.map((message) => {
              const mine = message.senderId === currentUser.id;
              const outboxFailed = message.outboxStatus === 'failed';

              return (
                <div
                  key={message.id}
                  id={`message-${message.id}`}
                  className={`scroll-mt-28 rounded-[28px] transition-colors duration-500 ${
                    mine ? 'flex justify-end' : 'flex items-start justify-start gap-2'
                  } ${highlightId === message.id ? '-m-1.5 bg-primary-container/70 p-1.5 ring-2 ring-primary/25' : ''}`}
                  onPointerDown={(event) => beginLongPress(message, event)}
                  onPointerMove={moveLongPress}
                  onPointerUp={clearLongPress}
                  onPointerCancel={clearLongPress}
                  onContextMenu={(event) => {
                    if (message.deleted) return;
                    event.preventDefault();
                    setActionMessage(message);
                  }}
                  onClickCapture={(event) => {
                    if (!suppressClick.current) return;
                    event.preventDefault();
                    event.stopPropagation();
                    suppressClick.current = false;
                  }}
                >
                  {!mine ? (
                    message.senderAvatar ? (
                      <img
                        src={message.senderAvatar}
                        alt=""
                        className="mt-0.5 h-9 w-9 shrink-0 rounded-[14px] object-cover shadow-sm ring-2 ring-surface-container-lowest"
                      />
                    ) : (
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] text-[13px] font-extrabold shadow-sm ring-2 ring-surface-container-lowest ${avatarTone(message.senderId || message.senderNickname)}`}
                      >
                        {message.senderNickname.slice(0, 1)}
                      </span>
                    )
                  ) : null}

                  <div className={mine ? 'flex max-w-[80%] flex-col items-end' : 'flex max-w-[80%] flex-col items-start'}>
                    {!mine ? (
                      <p className="mb-1 pl-1 text-[11px] font-bold tracking-[-0.005em] text-on-surface-variant">
                        {message.senderNickname}
                      </p>
                    ) : null}
                    <div
                      className={
                        mine
                          ? `select-none rounded-[22px] rounded-br-[8px] bg-primary px-3.5 py-2.5 text-on-primary shadow-[0_3px_0_rgba(62,31,14,0.14)] ${outboxFailed ? 'ring-2 ring-error/60' : ''}`
                          : 'select-none rounded-[22px] rounded-bl-[8px] border border-outline-variant/45 bg-surface-container-lowest px-3.5 py-2.5 text-on-surface shadow-[0_1px_2px_rgba(62,31,14,0.05)]'
                      }
                    >
                      {message.replyTo ? (
                        <QuotedMessage message={message} mine={mine} onJump={jumpToMessage} />
                      ) : null}
                      {message.deleted ? (
                        <p className="text-sm italic opacity-80">该消息已删除</p>
                      ) : (
                        <>
                          {message.text ? (
                            <p className="whitespace-pre-wrap break-words font-sans text-[15px] leading-relaxed">
                              {message.text}
                            </p>
                          ) : null}
                          {message.images.length > 0 ? (
                            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                              {message.images.map((url, index) => (
                                <button
                                  key={`${message.id}-${index}`}
                                  type="button"
                                  className="tap overflow-hidden rounded-[16px]"
                                  aria-label={`查看第 ${index + 1} 张聊天图片`}
                                  onClick={() => setViewer({ images: message.images, thumbs: message.imageThumbs, index })}
                                >
                                  <MediaImage
                                    src={url}
                                    thumbSrc={message.imageThumbs?.[index]}
                                    group="chat"
                                    alt="聊天图片"
                                    className="max-h-44 w-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                    <div className={`mt-1 flex flex-wrap items-center gap-1.5 px-1 ${mine ? 'justify-end' : 'justify-start'}`}>
                      <span className="text-[10.5px] font-medium tabular-nums text-on-surface-variant">
                        {formatDateTime(message.createdAt)}
                      </span>
                      {message.outboxStatus ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            outboxFailed
                              ? 'bg-error-container text-on-error-container'
                              : 'bg-surface-container-high text-on-surface-variant'
                          }`}
                          title={message.outboxError || undefined}
                        >
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                          {outboxFailed
                            ? '发送失败'
                            : message.outboxStatus === 'sending'
                              ? '发送中…'
                              : '等待发送'}
                        </span>
                      ) : null}
                      {outboxFailed && message.outboxId ? (
                        <button
                          type="button"
                          className="tap rounded-full bg-primary px-2.5 py-1 text-[10px] font-extrabold text-on-primary"
                          onClick={() => void handleRetryOutbox(message.outboxId as string)}
                        >
                          重试
                        </button>
                      ) : null}
                      {message.outboxId ? (
                        <button
                          type="button"
                          className="tap rounded-full bg-surface-container-high px-2.5 py-1 text-[10px] font-extrabold text-on-surface-variant hover:bg-surface-container-highest"
                          onClick={() => void handleCancelOutbox(message.outboxId as string)}
                        >
                          取消
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {blockedByMe || blockedMe ? null : (
        <form
          onSubmit={handleSend}
          className="relative z-10 shrink-0 px-3 pt-1"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
        >
          <div className="rounded-[28px] border border-outline-variant/55 bg-surface-container-low p-2.5 shadow-[0_-8px_26px_-20px_rgba(62,31,14,0.35)]">
            <ImagePicker images={images} onChange={setImages} disabled={sending} />
            {replyTo ? (
              <div className="mt-2 flex items-center gap-2.5 rounded-[20px] bg-secondary-container px-3 py-2.5 text-on-secondary-container">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-on-secondary-container/10">
                  <Quote className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-extrabold text-on-secondary-container/75">
                    回复 {replyTo.senderNickname}
                  </p>
                  <p className="truncate text-[13px] font-semibold leading-snug">
                    {replyTo.text.trim() || (replyTo.images.length > 0 ? '[图片]' : '')}
                  </p>
                </div>
                {replyTo.images.length > 0 ? (
                  <MediaImage
                    src={replyTo.imageThumbs?.[0] ?? replyTo.images[0]}
                    group="chat"
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-[12px] object-cover"
                  />
                ) : null}
                <button
                  type="button"
                  aria-label="取消引用"
                  className="tap flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-on-secondary-container/10 text-on-secondary-container hover:bg-on-secondary-container/15"
                  onClick={() => setReplyTo(null)}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : null}
            <div className="mt-2 flex items-end gap-2">
              <Textarea
                ref={textareaRef}
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={
                  replyTo
                    ? `回复 ${replyTo.senderNickname}…`
                    : online
                      ? '说点什么…'
                      : '当前离线，发送后会排队'
                }
                maxLength={2000}
                rows={1}
                className="max-h-32 flex-1 resize-none"
              />
              <Button
                type="submit"
                size="icon"
                aria-label="发送"
                className="h-[52px] w-[52px] min-h-[52px] shrink-0 rounded-full shadow-[0_3px_0_rgba(62,31,14,0.16)]"
                disabled={sending || (!text.trim() && images.length === 0)}
              >
                <Send className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>
            {error ? <p className="mt-1.5 px-2 text-sm font-semibold text-error">{error}</p> : null}
          </div>
        </form>
      )}

      <MessageActionSheet
        message={actionMessage}
        open={Boolean(actionMessage)}
        onOpenChange={(next) => {
          if (!next) setActionMessage(null);
        }}
        canQuote={Boolean(
          actionMessage && !actionMessage.deleted && !actionMessage.id.startsWith('local-'),
        )}
        canDelete={Boolean(actionMessage && canDeleteMessage(actionMessage))}
        canBlock={Boolean(
          actionMessage && actionMessage.senderId !== currentUser.id && !blockedByMe,
        )}
        onQuote={startQuote}
        onDelete={handleDelete}
        onBlocked={() => {
          reload();
          onBlockChanged?.();
        }}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!next && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除这条消息？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后，聊天里会显示“该消息已删除”，对方也不会再看到原来的内容。这个操作不能撤回。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-error text-on-error hover:bg-error/90"
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {viewer ? (
        <ImageViewer
          images={viewer.images}
          thumbnails={viewer.thumbs}
          group="chat"
          index={viewer.index}
          open
          onOpenChange={(next) => {
            if (!next) setViewer(null);
          }}
        />
      ) : null}
    </div>,
    document.body,
  );
}
