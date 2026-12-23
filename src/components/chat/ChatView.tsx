import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, ImageIcon, Quote, Send, ShieldOff, Users, Video as VideoIcon, X } from 'lucide-react';
import ImagePicker from '@/components/common/ImagePicker';
import ImageViewer from '@/components/common/ImageViewer';
import MediaImage from '@/components/common/MediaImage';
import MediaVideo from '@/components/common/MediaVideo';
import VideoPicker from '@/components/common/VideoPicker';
import EmptyState from '@/components/common/EmptyState';
import MessageActionSheet from '@/components/chat/MessageActionSheet';
import SafetyMenu from '@/components/safety/SafetyMenu';
import { GlassLayer } from '@/components/liquid-glass/glass-layer';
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
import { uploadVideo } from '@/lib/video';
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
  const label = deleted
    ? '原消息已删除'
    : reply.text.trim() || (reply.image ? '[图片]' : reply.video ? '[视频]' : '');
  const thumb = !deleted && reply.image ? reply.thumb : '';

  return (
    <button
      type="button"
      aria-label={`引用 ${reply.senderNickname}：${label}`}
      onClick={() => onJump(reply.id)}
      className={
        mine
          ? 'mb-1.5 flex w-full items-center gap-2 rounded-lg bg-black/10 px-2 py-1.5 text-left'
          : 'mb-1.5 flex w-full items-center gap-2 rounded-lg bg-black/[0.035] px-2 py-1.5 text-left'
      }
    >
      {thumb ? (
        <MediaImage src={thumb} group="chat" alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
      ) : reply.image && !deleted ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-black/5">
          <ImageIcon className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </span>
      ) : reply.video && !deleted ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-black/5">
          <VideoIcon className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[10px] font-medium ${mine ? 'text-white/80' : 'text-muted-foreground'}`}>
          {reply.senderNickname}
        </span>
        <span className={`block truncate text-[11px] ${mine ? 'text-white/85' : 'text-foreground/70'}`}>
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
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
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
    if (!content && images.length === 0 && !videoFile) return;
    if (videoFile && !online) {
      setError('当前离线，联网后才能发送视频');
      return;
    }
    setError('');
    setSending(true);
    try {
      let videos: string[] = [];
      if (videoFile) {
        setUploading(true);
        try {
          const uploaded = await uploadVideo(videoFile);
          videos = [uploaded.url];
        } finally {
          setUploading(false);
        }
      }
      const replySnapshot: IMessageReply | null = replyTo
        ? {
            id: replyTo.id,
            senderNickname: replyTo.senderNickname,
            text: replyTo.text,
            image: replyTo.images.length > 0,
            video: (replyTo.videos?.length ?? 0) > 0,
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
        videos,
        replyToId: replyTo?.id,
        replyTo: replySnapshot,
      });
      setText('');
      setImages([]);
      setVideoFile(null);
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
      setUploading(false);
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
      className="fixed inset-x-0 top-0 z-50 flex min-h-0 flex-col bg-[#fdf4e8]"
      style={{ height: viewportHeight ? `${viewportHeight}px` : '100dvh' }}
    >
      <header
        data-glass-host=""
        className="safe-top glass-bar shrink-0 border-b border-white/60 px-2 pb-1"
      >
        <GlassLayer
          material="clear"
          tint={0.5}
          blur={12}
          pull={false}
          swell={false}
          pulse={conversation.id}
          optics={{
            tintColor: 'hsl(34 100% 98%)',
            borderColor: 'hsl(30 55% 82%)',
            borderAlpha: 0.28,
            borderWidth: 1,
            outlineColor: '#ffffff',
            outlineAlpha: 0.45,
            outlineWidth: 1,
            saturation: 1.15,
            light: 0.55,
            reflection: 0.12,
            fresnel: 0.32,
            inner: 0.22,
            caustic: 0.08,
            rim: 0.55,
            shadow: 0.32,
            mirror: 0,
          }}
        />
        <div className="flex items-center gap-2 py-1.5">
          <Button size="icon" variant="ghost" aria-label="返回会话列表" onClick={onBack}>
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {peerId ? (
                <Link to={`/users/${peerId}`} className="min-w-0 truncate text-[15px] font-semibold text-foreground">
                  {title}
                </Link>
              ) : (
                <h2 className="truncate text-[15px] font-semibold text-foreground">{title}</h2>
              )}
              {conversation.type === 'group' ? (
                <Badge variant="secondary" className="shrink-0 rounded-full px-1.5 py-0 text-[10px]">
                  <Users className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
                  全员
                </Badge>
              ) : null}
            </div>
            <p className="truncate text-[11px] text-muted-foreground">{hint}</p>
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
            />
          ) : null}
        </div>
      </header>

      {blockedByMe || blockedMe ? (
        <div className="border-b border-amber-200/70 bg-amber-50 px-4 py-2.5 text-xs leading-relaxed text-amber-900">
          {blockedByMe ? (
            <div className="flex items-center justify-between gap-3">
              <span>你已拉黑对方，当前不能发新消息。</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 shrink-0 rounded-full border-amber-300 bg-white/70 px-3 text-amber-900"
                disabled={unblocking}
                onClick={() => void handleUnblock()}
              >
                <ShieldOff className="mr-1 h-3 w-3" aria-hidden="true" />
                {unblocking ? '处理中…' : '解除拉黑'}
              </Button>
            </div>
          ) : (
            <span>对方已把你拉黑，暂时不能发新消息。</span>
          )}
        </div>
      ) : null}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3"
      >
        {loading && displayMessages.length === 0 ? (
          <p className="text-sm text-muted-foreground">加载中…</p>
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
                  className="h-7 rounded-full px-3 text-xs"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlder()}
                >
                  {loadingOlder ? '加载中…' : '加载更早的消息'}
                </Button>
              </div>
            ) : null}
            {displayMessages.map((message) => {
              const mine = message.senderId === currentUser.id;
              // 刚发出的消息会从本地待发件箱里的临时 id 换成服务端 id，用 clientId 当 key 才不会重新挂载视频播放器。
              const messageKey = message.clientId ? `${message.senderId}:${message.clientId}` : message.id;

            return (
              <div
                key={messageKey}
                id={`message-${message.id}`}
                className={`scroll-mt-24 rounded-2xl transition-colors duration-500 ${
                  mine ? 'flex items-end justify-end gap-1.5' : 'flex items-end justify-start gap-1.5'
                } ${highlightId === message.id ? 'bg-primary/10' : ''}`}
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
                      className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-white/70"
                    />
                  ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[hsl(32_100%_90%)] to-[hsl(24_100%_82%)] text-xs font-semibold text-[hsl(22_75%_30%)] ring-1 ring-white/70">
                      {message.senderNickname.slice(0, 1)}
                    </span>
                  )
                ) : null}

                <div className={mine ? 'flex max-w-[78%] flex-col items-end' : 'flex max-w-[78%] flex-col items-start'}>
                  {!mine ? (
                    <p className="mb-0.5 px-1 text-[10px] font-medium text-muted-foreground">
                      {message.senderNickname}
                    </p>
                  ) : null}
                  <div
                    className={
                      mine
                        ? 'select-none rounded-[18px] rounded-br-md bg-gradient-to-br from-[hsl(28_95%_62%)] to-[hsl(22_88%_54%)] px-3 py-2 text-primary-foreground shadow-[0_8px_18px_-10px_hsl(22_80%_45%/0.8)]'
                        : 'select-none rounded-[18px] rounded-bl-md border border-white/70 bg-white/85 px-3 py-2 text-foreground shadow-[0_6px_16px_-12px_hsl(25_40%_30%/0.5)]'
                    }
                  >
                    {message.replyTo ? (
                      <QuotedMessage message={message} mine={mine} onJump={jumpToMessage} />
                    ) : null}
                    {message.deleted ? (
                      <p className="text-sm italic opacity-70">该消息已删除</p>
                    ) : (
                      <>
                        {message.text ? (
                          <p className="whitespace-pre-wrap break-words text-[14.5px] leading-relaxed font-sans">
                            {message.text}
                          </p>
                        ) : null}
                        {message.images.length > 0 ? (
                          <div className="mt-1 grid grid-cols-2 gap-1">
                            {message.images.map((url, index) => (
                              <button
                                key={`${messageKey}-${index}`}
                                type="button"
                                className="tap overflow-hidden rounded-xl"
                                aria-label={`查看第 ${index + 1} 张聊天图片`}
                                onClick={() => setViewer({ images: message.images, thumbs: message.imageThumbs, index })}
                              >
                                <MediaImage
                                  src={url}
                                  thumbSrc={message.imageThumbs?.[index]}
                                  group="chat"
                                  alt="聊天图片"
                                  className="max-h-40 w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        ) : null}
                        {(message.videos?.length ?? 0) > 0 ? (
                          <div className="mt-1 space-y-1">
                            {message.videos?.map((url, index) => (
                              <MediaVideo key={`${messageKey}-video-${index}`} src={url} />
                            ))}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 px-1">
                    <span className="text-[10px] text-muted-foreground">
                      {formatDateTime(message.createdAt)}
                    </span>
                    {message.outboxStatus ? (
                      <span
                        className={
                          message.outboxStatus === 'failed'
                            ? 'text-[10px] text-destructive'
                            : 'text-[10px] text-muted-foreground'
                        }
                        title={message.outboxError || undefined}
                      >
                        {message.outboxStatus === 'failed'
                          ? message.outboxError
                            ? `发送失败：${message.outboxError}`
                            : '发送失败'
                          : message.outboxStatus === 'sending'
                            ? '发送中…'
                            : '等待发送'}
                      </span>
                    ) : null}
                    {message.outboxStatus === 'failed' && message.outboxId ? (
                      <button
                        type="button"
                        className="text-[10px] text-primary underline"
                        onClick={() => void handleRetryOutbox(message.outboxId as string)}
                      >
                        重试
                      </button>
                    ) : null}
                    {message.outboxId ? (
                      <button
                        type="button"
                        className="text-[10px] text-muted-foreground underline"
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
          data-glass-host=""
          className="glass-bar shrink-0 border-t border-white/60 px-2.5 pt-2"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
        >
          <GlassLayer
            material="clear"
            tint={0.58}
            blur={14}
            pull={false}
            swell={false}
            pulse={sending}
            optics={{
              tintColor: 'hsl(34 100% 98%)',
              borderColor: 'hsl(30 55% 82%)',
              borderAlpha: 0.3,
              borderWidth: 1,
              outlineColor: '#ffffff',
              outlineAlpha: 0.5,
              outlineWidth: 1,
              saturation: 1.14,
              light: 0.52,
              reflection: 0.1,
              fresnel: 0.3,
              inner: 0.22,
              caustic: 0.08,
              rim: 0.55,
              shadow: 0.38,
              mirror: 0,
            }}
          />
          <div className="flex flex-wrap items-end gap-2">
            <ImagePicker images={images} onChange={setImages} disabled={sending} />
            <VideoPicker video={videoFile} onChange={setVideoFile} disabled={sending} />
          </div>
          {replyTo ? (
            <div className="mt-1 flex items-center gap-2 rounded-xl bg-white/70 px-2.5 py-1.5">
              <Quote className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-medium text-muted-foreground">
                  回复 {replyTo.senderNickname}
                </p>
                <p className="truncate text-[11px] text-foreground/75">
                  {replyTo.text.trim()
                    || (replyTo.images.length > 0 ? '[图片]' : (replyTo.videos?.length ?? 0) > 0 ? '[视频]' : '')}
                </p>
              </div>
              {replyTo.images.length > 0 ? (
                <MediaImage
                  src={replyTo.imageThumbs?.[0] ?? replyTo.images[0]}
                  group="chat"
                  alt=""
                  className="h-8 w-8 shrink-0 rounded-md object-cover"
                />
              ) : null}
              {replyTo.images.length === 0 && (replyTo.videos?.length ?? 0) > 0 ? (
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-black/5">
                  <VideoIcon className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                </span>
              ) : null}
              <button
                type="button"
                aria-label="取消引用"
                className="tap flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                onClick={() => setReplyTo(null)}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
          <div className="mt-1 flex items-end gap-2">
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
              disabled={sending}
              className="max-h-28 min-h-10 flex-1 resize-none rounded-2xl bg-white/80"
            />
            <Button
              type="submit"
              size="icon"
              aria-label="发送"
              className="h-10 w-10 shrink-0 rounded-full"
              disabled={sending || (!text.trim() && images.length === 0 && !videoFile)}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {uploading ? (
            <p className="mt-1 text-xs text-muted-foreground" role="status">
              视频上传中…
            </p>
          ) : null}
          {error ? <p className="mt-1 text-sm text-destructive">{error}</p> : null}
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
              className="bg-destructive text-white hover:bg-destructive/90"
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
