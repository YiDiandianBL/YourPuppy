import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Crown,
  Flag,
  PawPrint,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import ReportDialog from '@/components/safety/ReportDialog';
import EmptyState from '@/components/common/EmptyState';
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
import { useAuth } from '@/contexts/auth-context';
import { blockUser, unblockUser } from '@/lib/repo/safety';
import { getUserById } from '@/lib/repo/users';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import type { IUser } from '@/lib/types';

export default function UserProfilePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const [profile, setProfile] = useState<IUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const { offline } = useNetworkStatus();

  useEffect(() => {
    let active = true;
    getUserById(id)
      .then((row) => {
        if (active) setProfile(row ?? null);
      })
      .catch(() => {
        if (active) setProfile(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const isSelf = Boolean(profile && me && profile.id === me.id);

  const confirmBlock = async () => {
    if (!profile || blocking) return;
    if (offline) {
      toast.error('离线时不能拉黑，联网后再试');
      return;
    }
    setBlocking(true);
    const result = await blockUser(profile.id);
    setBlocking(false);
    setBlockOpen(false);
    if (!result.ok) {
      toast.error(result.message ?? '拉黑失败');
      return;
    }
    setProfile({ ...profile, blockedByMe: true });
    toast.success('已拉黑');
  };

  const handleUnblock = async () => {
    if (!profile) return;
    const result = await unblockUser(profile.id);
    if (!result.ok) {
      toast.error(result.message ?? '解除失败');
      return;
    }
    setProfile({ ...profile, blockedByMe: false });
    toast.success('已解除拉黑');
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="tap mb-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-container-low py-1.5 pl-1.5 pr-4 text-sm font-bold text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container-lowest text-primary shadow-sm"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2.4} />
        </span>
        返回
      </button>

      {loading ? (
        <div className="m3-card relative overflow-hidden p-6" aria-busy="true">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-primary-container/70"
          />
          <div className="relative flex items-center gap-4">
            <span className="h-24 w-24 shrink-0 animate-pulse rounded-full bg-surface-container-high" />
            <div className="flex-1 space-y-2.5">
              <span className="block h-5 w-32 animate-pulse rounded-full bg-surface-container-high" />
              <span className="block h-3.5 w-24 animate-pulse rounded-full bg-surface-container" />
              <span className="block h-3 w-36 animate-pulse rounded-full bg-surface-container" />
            </div>
          </div>
          <p className="relative mt-5 text-center text-sm font-semibold text-on-surface-variant">
            加载中…
          </p>
        </div>
      ) : !profile ? (
        <EmptyState
          className="[&_p]:text-balance"
          icon={<UserX className="h-6 w-6" aria-hidden="true" />}
          title="这个用户不存在，或者你们不在同一个团体。"
          description="确认一下链接，或者返回上一页再看看。"
          action={
            <Button variant="secondary" onClick={() => navigate(-1)}>
              返回上一页
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {/* 成员档案主视觉：橙色大块 + 大号头像 + 角色 / 拉黑状态胶囊 */}
          <section className="relative overflow-hidden rounded-[36px] bg-primary p-6 text-on-primary shadow-[0_6px_0_rgba(62,31,14,0.12)]">
            <span
              aria-hidden="true"
              className="m3-sunburst absolute -right-16 -top-16 h-56 w-56 text-brand-orange"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-20 -left-12 h-48 w-48 rounded-[46%] bg-brand-orange/35"
            />

            <div className="relative flex items-start justify-between gap-3">
              <div className="relative shrink-0">
                {profile.avatar ? (
                  <img
                    src={profile.avatar}
                    alt=""
                    className="h-24 w-24 rounded-full object-cover shadow-lg ring-4 ring-on-primary/25"
                  />
                ) : (
                  <span className="flex h-24 w-24 items-center justify-center rounded-full bg-sun text-4xl font-extrabold text-on-sun shadow-[0_5px_0_rgba(62,31,14,0.22)] ring-4 ring-on-primary/25">
                    {profile.nickname.slice(0, 1)}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="m3-float absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full bg-surface-container-lowest text-primary shadow-md"
                >
                  <PawPrint className="h-[18px] w-[18px]" strokeWidth={2.4} />
                </span>
              </div>

              {profile.blockedByMe ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-error-container px-3 py-1.5 text-[11px] font-extrabold text-on-error-container shadow-sm">
                  <ShieldOff className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
                  已拉黑
                </span>
              ) : null}
            </div>

            <div className="relative mt-5">
              <h1 className="truncate text-[30px] font-extrabold leading-[1.08] tracking-[-0.045em]">
                {profile.nickname}
              </h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-on-primary/85">
                <span className="inline-flex items-center gap-1 rounded-full bg-on-primary/15 px-2.5 py-1 text-[11px] font-extrabold text-on-primary">
                  {profile.role === 'owner' ? (
                    <Crown className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
                  ) : (
                    <PawPrint className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
                  )}
                  {profile.role === 'owner' ? '主人' : '小狗'}
                </span>
                <span aria-hidden="true" className="text-on-primary/50">
                  ·
                </span>
                <span className="truncate">@{profile.username}</span>
              </p>
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-on-primary/75">
                <CalendarDays className="h-3.5 w-3.5" strokeWidth={2.3} aria-hidden="true" />
                加入于 {profile.createdAt.slice(0, 10)}
              </p>
            </div>
          </section>

          {profile.blockedMe ? (
            <div className="flex items-start gap-2.5 rounded-[24px] bg-lemon-container px-4 py-3.5 text-on-lemon-container">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-on-lemon-container/10">
                <ShieldAlert className="h-4 w-4" strokeWidth={2.3} aria-hidden="true" />
              </span>
              <p className="min-w-0 flex-1 pt-1 text-[13px] font-semibold leading-relaxed">
                对方已经把你拉黑，你暂时不能和对方聊天或互动。
              </p>
            </div>
          ) : null}

          {profile.latestStatus ? (
            <section className="relative overflow-hidden rounded-[32px] bg-tertiary-container p-5 text-on-tertiary-container">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-white/35"
              />
              <div className="relative flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-on-tertiary-container/10">
                  <Sparkles className="h-4 w-4" strokeWidth={2.3} aria-hidden="true" />
                </span>
                <p className="text-[12px] font-extrabold tracking-[0.02em] opacity-80">最新状态</p>
              </div>
              <p className="relative mt-2.5 text-[15px] font-semibold leading-relaxed">
                {profile.latestStatus.text}
              </p>
            </section>
          ) : null}

          {!isSelf ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="outline"
                className="min-h-12 flex-1 border-outline-variant bg-surface-container-lowest px-5 text-on-surface hover:bg-surface-container-high"
                disabled={offline}
                onClick={() => setReportOpen(true)}
              >
                <Flag className="h-4 w-4" aria-hidden="true" />
                举报
              </Button>
              {profile.blockedByMe ? (
                <Button
                  variant="secondary"
                  className="min-h-12 flex-1 px-5"
                  disabled={offline}
                  onClick={() => void handleUnblock()}
                >
                  <ShieldOff className="h-4 w-4" aria-hidden="true" />
                  解除拉黑
                </Button>
              ) : (
                <Button
                  variant="destructive"
                  className="min-h-12 flex-1 px-5"
                  disabled={offline}
                  onClick={() => setBlockOpen(true)}
                >
                  <UserX className="h-4 w-4" aria-hidden="true" />
                  拉黑
                </Button>
              )}
            </div>
          ) : null}
        </div>
      )}

      {profile ? (
        <ReportDialog
          targetType="user"
          targetId={profile.id}
          targetLabel={`${profile.nickname}（@${profile.username}）`}
          open={reportOpen}
          onOpenChange={setReportOpen}
        />
      ) : null}

      <AlertDialog open={blockOpen} onOpenChange={setBlockOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <span
              aria-hidden="true"
              className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-[18px] bg-error-container text-on-error-container sm:mx-0"
            >
              <UserX className="h-5 w-5" strokeWidth={2.4} />
            </span>
            <AlertDialogTitle>拉黑 {profile?.nickname ?? '这个人'}？</AlertDialogTitle>
            <AlertDialogDescription>
              拉黑后，对方的动态和评论不会出现在你这里，个人页隐藏对方状态，聊天也不能发新消息。绑定关系默认保留，可以在“我的 → 黑名单”解除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={blocking}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={blocking}
              onClick={(event) => {
                event.preventDefault();
                void confirmBlock();
              }}
            >
              {blocking ? '处理中…' : '确认拉黑'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
