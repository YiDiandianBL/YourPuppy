import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, MessageCircle, PawPrint, Users } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import EmptyState from '@/components/common/EmptyState';
import CoinBalance from '@/components/coins/CoinBalanceBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/auth-context';
import { useNotifications } from '@/contexts/notification-context';
import { useIncomingRequests, usePuppyCards, usePuppyStatuses } from '@/hooks/useData';
import { formatRelativeTime } from '@/lib/time';

export default function OwnerHomePage() {
  const { user } = useAuth();
  const { cards, loading } = usePuppyCards(user?.id);
  const { requests } = useIncomingRequests(user?.id);
  const { statuses } = usePuppyStatuses(user?.id);
  const { markStatusSeen } = useNotifications();

  // 主人正在首页看状态，清掉「有新状态」小红点
  useEffect(() => {
    if (Object.keys(statuses).length > 0) markStatusSeen();
  }, [statuses, markStatusSeen]);

  if (!user) return null;

  return (
    <div className="space-y-5">
      <PageHeader title="主人首页" description={`你好，${user.nickname}`} />

      <section aria-label="首页概览" className="grid grid-cols-2 gap-3">
        <div className="relative min-h-[142px] overflow-hidden rounded-[32px] bg-primary p-5 text-on-primary shadow-[0_5px_0_rgba(62,31,14,0.12)]">
          <span aria-hidden="true" className="m3-sunburst absolute -bottom-11 -right-11 h-36 w-36 text-primary-container" />
          <div className="relative flex items-center justify-between">
            <p className="text-xs font-bold text-on-primary/80">我的小狗</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-on-primary/15">
              <PawPrint className="h-[18px] w-[18px]" strokeWidth={2.3} aria-hidden="true" />
            </span>
          </div>
          <p className="relative mt-5 flex items-baseline gap-1 text-[46px] font-extrabold leading-none tracking-[-0.055em] tabular-nums">
            {cards.length}
            <span className="text-sm font-bold tracking-normal text-on-primary/80">只</span>
          </p>
        </div>

        <div className="relative min-h-[142px] overflow-hidden rounded-[32px] bg-secondary p-5 text-secondary-foreground">
          <span aria-hidden="true" className="pointer-events-none absolute -right-7 -top-8 h-24 w-24 rounded-full bg-secondary-foreground/10" />
          <div className="relative flex items-center justify-between">
            <p className="text-xs font-bold text-secondary-foreground/75">待处理申请</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary-foreground/10">
              <Bell className="h-[18px] w-[18px]" strokeWidth={2.3} aria-hidden="true" />
            </span>
          </div>
          <p className="relative mt-5 flex items-baseline gap-1 text-[46px] font-extrabold leading-none tracking-[-0.055em] tabular-nums">
            {requests.length}
            <span className="text-sm font-bold tracking-normal text-secondary-foreground/70">条</span>
          </p>
        </div>
      </section>

      {requests.length > 0 ? (
        <section className="flex items-center gap-3 rounded-[28px] bg-tertiary-container px-4 py-3.5 text-on-tertiary-container">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-on-tertiary-container/10">
            <Bell className="h-5 w-5" strokeWidth={2.3} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold leading-snug">有 {requests.length} 条绑定申请等你处理</p>
            <Link
              to="/owner/members"
              className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold underline decoration-2 underline-offset-4"
            >
              去成员页处理
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : null}

      <section className="space-y-3 pt-1">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[20px] font-extrabold tracking-[-0.025em] text-on-surface">小狗的近况</h2>
          {cards.length > 0 ? (
            <span className="rounded-full bg-primary-container px-2.5 py-1 text-[11px] font-extrabold text-on-primary-container">
              {cards.length} 位毛孩子
            </span>
          ) : null}
        </div>

        {loading ? (
          <div className="m3-card flex items-center gap-3 p-4">
            <span className="h-12 w-12 animate-pulse rounded-[18px] bg-surface-container-high" />
            <div className="flex-1 space-y-2">
              <span className="block h-3.5 w-24 animate-pulse rounded-full bg-surface-container-high" />
              <span className="block h-3 w-40 animate-pulse rounded-full bg-surface-container" />
            </div>
          </div>
        ) : cards.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="还没有绑定小狗"
            description="去成员页输入小狗的账户名，发送绑定申请。"
            action={
              <Button size="sm" asChild>
                <Link to="/owner/members">去绑定小狗</Link>
              </Button>
            }
          />
        ) : (
          <ul className="space-y-3">
            {cards.map(({ puppy, balance }, index) => {
              const status = statuses[puppy.id];
              const avatarTones = [
                'bg-secondary text-secondary-foreground',
                'bg-tertiary-container text-on-tertiary-container',
                'bg-sky-container text-on-sky-container',
                'bg-blush-container text-on-blush-container',
              ];
              return (
                <li key={puppy.id} className="m3-card relative overflow-hidden p-4">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full ${
                      index % 2 === 0 ? 'bg-primary-container/60' : 'bg-secondary-container/60'
                    }`}
                  />
                  <div className="relative flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {puppy.avatar ? (
                        <img
                          src={puppy.avatar}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-[18px] object-cover"
                        />
                      ) : (
                        <span
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] text-lg font-extrabold ${avatarTones[index % avatarTones.length]}`}
                        >
                          {puppy.nickname.slice(0, 1)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[17px] font-extrabold tracking-[-0.02em] text-on-surface">
                            {puppy.nickname}
                          </span>
                          <Badge variant="secondary">小狗</Badge>
                        </div>
                        <p className="mt-0.5 truncate text-xs font-medium text-on-surface-variant">
                          @{puppy.username}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <CoinBalance balance={balance} />
                      <Button size="icon" variant="ghost" className="h-9 w-9" asChild>
                        <Link to="/owner/members" aria-label={`查看 ${puppy.nickname}`}>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </div>

                  <div className="relative mt-3 flex items-start gap-2 rounded-[20px] bg-surface-container-high px-3.5 py-2.5 text-[13px] leading-relaxed text-on-surface">
                    <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={2.2} aria-hidden="true" />
                    <p className="min-w-0">
                      {status ? (
                        <>
                          <span className="font-bold text-on-surface-variant">状态：</span>
                          {status.text}
                          <span className="ml-1 text-xs font-medium text-on-surface-variant">
                            · {formatRelativeTime(status.createdAt)}
                          </span>
                        </>
                      ) : (
                        <span className="text-on-surface-variant">还没有更新状态</span>
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
