import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  FileText,
  HardDrive,
  Image,
  Info,
  MessageSquareText,
  Trash2,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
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
import { clearLocalCache, getCacheStats, type ICacheStats } from '@/lib/local-cache';
import { clearMediaCache, MEDIA_LIMITS } from '@/lib/media-cache';

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const EMPTY: ICacheStats = {
  responseEntries: 0,
  responseBytes: 0,
  mediaBytes: 0,
  mediaEntries: 0,
  chatBytes: 0,
  feedBytes: 0,
};

export default function StorageSettingsPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<ICacheStats>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [confirmKind, setConfirmKind] = useState<'chat' | 'feed' | 'all' | null>(null);

  const refresh = useCallback(async () => {
    setStats(await getCacheStats());
  }, []);

  useEffect(() => {
    let alive = true;
    const run = () => {
      if (alive) void refresh();
    };
    queueMicrotask(run);
    window.addEventListener('puppy:cache-updated', run);
    return () => {
      alive = false;
      window.removeEventListener('puppy:cache-updated', run);
    };
  }, [refresh]);

  const clear = async (kind: 'chat' | 'feed' | 'all') => {
    if (busy) return;
    const label = kind === 'chat' ? '聊天图片' : kind === 'feed' ? '动态/状态图片' : '全部本地缓存';
    setConfirmKind(null);
    setBusy(true);
    try {
      if (kind === 'all') {
        await clearLocalCache();
      } else {
        await clearMediaCache(kind);
      }
      await refresh();
      toast.success(`${label}已清理`);
    } finally {
      setBusy(false);
    }
  };

  const totalPercent = Math.min(100, (stats.mediaBytes / MEDIA_LIMITS.global) * 100);
  const chatPercent = Math.min(100, (stats.chatBytes / MEDIA_LIMITS.chat) * 100);
  const feedPercent = Math.min(100, (stats.feedBytes / MEDIA_LIMITS.feed) * 100);

  return (
    <div className="m3-app relative min-h-dvh overflow-x-clip">
      <div className="relative z-10 mx-auto w-full max-w-2xl space-y-4 px-4 pb-16 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="tap inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface-container px-3.5 py-2 text-[13px] font-extrabold text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回
        </button>
        <PageHeader title="本地缓存" description="断网时也能查看已经加载过的内容" />

        <section className="relative overflow-hidden rounded-[32px] bg-primary p-5 text-on-primary shadow-[0_5px_0_rgba(62,31,14,0.12)]">
          <span
            aria-hidden="true"
            className="m3-sunburst absolute -right-14 -top-14 h-52 w-52 text-primary-container"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-12 -left-10 h-36 w-36 rounded-[46%] bg-brand-orange/35"
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 rotate-[-3deg] items-center justify-center rounded-[18px] bg-sun text-on-sun shadow-[0_3px_0_rgba(62,31,14,0.16)]"
              >
                <HardDrive className="h-6 w-6" strokeWidth={2.4} />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-extrabold tracking-[-0.02em]">图片缓存</p>
                <p className="mt-0.5 text-[11px] font-bold leading-snug text-on-primary/80">
                  已用 {formatBytes(stats.mediaBytes)} / 上限 {formatBytes(MEDIA_LIMITS.global)}
                </p>
              </div>
            </div>
            <p className="shrink-0 text-[44px] font-extrabold leading-none tracking-[-0.06em] tabular-nums">
              {totalPercent.toFixed(0)}
              <span className="ml-0.5 text-lg font-bold tracking-normal text-on-primary/80">%</span>
            </p>
          </div>
          <div className="relative mt-4">
            <div className="h-3.5 overflow-hidden rounded-full bg-on-primary/20 p-0.5">
              <div
                className="h-full rounded-full bg-sun transition-[width] duration-300"
                style={{ width: `${totalPercent}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] font-bold text-on-primary/70">
              <span>0</span>
              <span>{formatBytes(MEDIA_LIMITS.global)}</span>
            </div>
          </div>
          <p className="relative mt-3 text-[11px] leading-relaxed text-on-primary/80">
            只缓存打开过的会话和已加载的动态；未看过的原图不会提前下载。超出上限会按最近使用时间清理最旧图片。
          </p>
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <section className="relative overflow-hidden rounded-[28px] bg-sky-container p-4 text-on-sky-container">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-7 -top-9 h-24 w-24 rounded-full bg-surface-container-lowest/40"
            />
            <div className="relative flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px] bg-surface-container-lowest/75"
                >
                  <MessageSquareText className="h-5 w-5" strokeWidth={2.3} />
                </span>
                <p className="text-[15px] font-extrabold tracking-[-0.02em]">聊天图片</p>
              </div>
              <span className="rounded-full bg-surface-container-lowest/70 px-2.5 py-1 text-[11px] font-extrabold tabular-nums">
                {chatPercent.toFixed(0)}%
              </span>
            </div>
            <p className="relative mt-3 text-xs font-bold opacity-80">
              {formatBytes(stats.chatBytes)} / {formatBytes(MEDIA_LIMITS.chat)}
            </p>
            <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-on-sky-container/15">
              <div
                className="h-full rounded-full bg-on-sky-container transition-[width] duration-300"
                style={{ width: `${chatPercent}%` }}
              />
            </div>
            <Button
              variant="ghost"
              className="relative mt-4 min-h-11 w-full bg-surface-container-lowest/75 text-[13px] font-extrabold text-on-sky-container hover:bg-surface-container-lowest active:bg-surface-container-lowest"
              disabled={busy}
              onClick={() => setConfirmKind('chat')}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              清理聊天图片
            </Button>
          </section>

          <section className="relative overflow-hidden rounded-[28px] bg-blush-container p-4 text-on-blush-container">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-7 -top-9 h-24 w-24 rounded-full bg-surface-container-lowest/40"
            />
            <div className="relative flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px] bg-surface-container-lowest/75"
                >
                  <Image className="h-5 w-5" strokeWidth={2.3} />
                </span>
                <p className="text-[15px] font-extrabold tracking-[-0.02em]">动态 / 状态图片</p>
              </div>
              <span className="rounded-full bg-surface-container-lowest/70 px-2.5 py-1 text-[11px] font-extrabold tabular-nums">
                {feedPercent.toFixed(0)}%
              </span>
            </div>
            <p className="relative mt-3 text-xs font-bold opacity-80">
              {formatBytes(stats.feedBytes)} / {formatBytes(MEDIA_LIMITS.feed)}
            </p>
            <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-on-blush-container/15">
              <div
                className="h-full rounded-full bg-on-blush-container transition-[width] duration-300"
                style={{ width: `${feedPercent}%` }}
              />
            </div>
            <Button
              variant="ghost"
              className="relative mt-4 min-h-11 w-full bg-surface-container-lowest/75 text-[13px] font-extrabold text-on-blush-container hover:bg-surface-container-lowest active:bg-surface-container-lowest"
              disabled={busy}
              onClick={() => setConfirmKind('feed')}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              清理动态图片
            </Button>
          </section>
        </div>

        <section className="relative overflow-hidden rounded-[28px] border border-outline-variant/50 bg-surface-container-low p-4 shadow-sm sm:p-5">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-lemon-container/70"
          />
          <div className="relative flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-lemon-container text-on-lemon-container"
            >
              <FileText className="h-5 w-5" strokeWidth={2.3} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-extrabold tracking-[-0.02em] text-on-surface">文字和页面缓存</p>
              <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                已缓存 {stats.responseEntries} 个页面数据，约 {formatBytes(stats.responseBytes)}。包含会话摘要、聊天文字、动态和评论文字、首页/成员/金币/商店/我的上次内容。
              </p>
            </div>
          </div>
          <Button
            variant="destructive"
            className="relative mt-4 min-h-11 w-full font-extrabold"
            disabled={busy}
            onClick={() => setConfirmKind('all')}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            清空全部本地缓存
          </Button>
          <p className="relative mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-on-surface-variant">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            清空不会删除服务器数据，也不会退出登录；下次联网会重新缓存。
          </p>
        </section>

        <AlertDialog
          open={confirmKind !== null}
          onOpenChange={(next) => {
            if (!next) setConfirmKind(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <span
                aria-hidden="true"
                className="mb-1 flex h-12 w-12 items-center justify-center self-center rounded-[18px] bg-error-container text-on-error-container sm:self-start"
              >
                <Trash2 className="h-5 w-5" strokeWidth={2.4} />
              </span>
              <AlertDialogTitle>
                清理{confirmKind === 'chat' ? '聊天图片' : confirmKind === 'feed' ? '动态/状态图片' : '全部本地缓存'}？
              </AlertDialogTitle>
              <AlertDialogDescription>
                清理后断网时这些内容需要重新联网加载，服务器上的数据不会受影响。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>保留</AlertDialogCancel>
              <AlertDialogAction
                disabled={busy}
                className="bg-error text-on-error hover:bg-error/90"
                onClick={(event) => {
                  event.preventDefault();
                  if (confirmKind) void clear(confirmKind);
                }}
              >
                {busy ? '清理中…' : '确认清理'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
