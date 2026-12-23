import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bone,
  CloudRain,
  Coins,
  MessageCircle,
  PencilLine,
  Receipt,
  ShoppingBag,
  Sparkles,
  UserRound,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import CoinTxDialog from '@/components/coins/CoinTxDialog';
import StatusDialog from '@/components/status/StatusDialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/auth-context';
import { useCoinBalance, usePairOwner, usePuppyStatus } from '@/hooks/useData';
import { useLiveTick } from '@/lib/live';
import { getCoinEvents } from '@/lib/repo/coinEvents';
import { formatRelativeTime } from '@/lib/time';
import type { ICoinEvent } from '@/lib/types';

export default function PuppyHomePage() {
  const { user } = useAuth();
  const { balance, loading } = useCoinBalance(user?.id);
  const { owner } = usePairOwner(user?.id);
  const { status, reload: reloadStatus } = usePuppyStatus(user?.id);
  const [txOpen, setTxOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [latestCoin, setLatestCoin] = useState<ICoinEvent | null>(null);
  const tick = useLiveTick();

  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    void getCoinEvents().then((data) => {
      if (alive) setLatestCoin(data.latest);
    });
    return () => {
      alive = false;
    };
  }, [user, tick]);

  if (!user) return null;

  const good = latestCoin?.type === 'add';

  return (
    <div className="space-y-3.5">
      <PageHeader title="小狗首页" description={`你好，${user.nickname}`} />

      {/* Wallet hero */}
      <section className="relative overflow-hidden rounded-[36px] bg-primary p-4 text-on-primary shadow-[0_6px_0_rgba(62,31,14,0.12)]">
        <span aria-hidden="true" className="m3-sunburst absolute -right-14 -top-16 h-56 w-56 text-brand-orange" />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rounded-[46%] bg-brand-orange/35"
        />
        <div className="relative flex items-center justify-between">
          <p className="text-[13px] font-bold text-on-primary/85">我的 puppy 币</p>
          <span className="flex h-11 w-11 rotate-3 items-center justify-center rounded-[16px] bg-sun text-on-sun shadow-[0_3px_0_rgba(62,31,14,0.16)]">
            <Coins className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
          </span>
        </div>
        <div className="relative mt-1.5 flex items-baseline gap-2.5">
          <span className="text-[58px] font-extrabold leading-[0.92] tracking-[-0.06em] tabular-nums">
            {loading ? '—' : balance}
          </span>
          <span className="text-base font-bold text-on-primary/80">币</span>
        </div>
        <button
          type="button"
          onClick={() => setTxOpen(true)}
          className="tap relative mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-on-primary/15 px-4 py-2 text-xs font-extrabold text-on-primary hover:bg-on-primary/25"
        >
          <Receipt className="h-4 w-4" aria-hidden="true" />
          查看流水
        </button>
      </section>

      {latestCoin ? (
        <section
          data-testid="latest-coin-event"
          className={`relative flex items-center gap-3 overflow-hidden rounded-[28px] px-4 py-2.5 ${
            good
              ? 'bg-lemon-container text-on-lemon-container'
              : 'bg-sky-container text-on-sky-container'
          }`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-7 -top-8 h-24 w-24 rounded-full bg-white/35"
          />
          <span
            className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] ${
              good ? 'bg-sun text-on-sun' : 'bg-surface-container-lowest/70 text-on-sky-container'
            }`}
          >
            {good ? (
              <Bone className="h-6 w-6 -rotate-12" strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <CloudRain className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />
            )}
          </span>
          <div className="relative min-w-0 flex-1">
            <p className="text-[15px] font-extrabold tracking-[-0.02em]">
              {good ? 'Good Boy' : 'Bad Boy'}
              <span className="ml-2 tabular-nums">
                {good ? '+' : '−'}
                {latestCoin.amount} 币
              </span>
            </p>
            <p className="mt-0.5 truncate text-xs font-medium opacity-75">
              {latestCoin.note || '主人调整了你的 puppy 币'} · {formatRelativeTime(latestCoin.createdAt)}
            </p>
          </div>
        </section>
      ) : null}

      {!owner && !loading ? (
        <section className="relative overflow-hidden rounded-[28px] border border-dashed border-outline-variant bg-surface-container-low p-4">
          <div className="flex items-center gap-2">
            <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
            <p className="text-sm font-extrabold text-on-surface">还没有绑定主人</p>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
            绑定主人后，才有人的首页会显示你的余额和状态。
          </p>
          <Button size="sm" className="mt-3.5" asChild>
            <Link to="/puppy/profile">去绑定主人</Link>
          </Button>
        </section>
      ) : null}

      {/* Status */}
      <section className="relative overflow-hidden rounded-[32px] bg-secondary p-4 text-secondary-foreground">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-12 -right-10 h-36 w-36 rounded-full bg-secondary-foreground/8"
        />
        <div className="relative flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
            <p className="text-[15px] font-extrabold tracking-[-0.02em]">我的状态</p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="text-secondary-foreground hover:bg-secondary-foreground/10 active:bg-secondary-foreground/15"
            onClick={() => setStatusOpen(true)}
          >
            <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
            更新
          </Button>
        </div>
        <p className="relative mt-2 max-w-sm text-[15px] font-semibold leading-relaxed">
          {status ?? (
            <span className="font-medium opacity-65">还没有更新状态，主人首页会显示这里的话。</span>
          )}
        </p>
      </section>

      {/* Quick destinations */}
      <section aria-label="快捷入口" className="grid grid-cols-3 gap-3">
        <Link
          to="/puppy/store"
          className="tap group relative flex flex-col items-start gap-2.5 overflow-hidden rounded-[28px] bg-tertiary-container p-3.5 text-on-tertiary-container"
        >
          <span aria-hidden="true" className="pointer-events-none absolute -right-5 -bottom-7 h-20 w-20 rounded-full bg-white/35" />
          <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-lowest/65">
            <ShoppingBag className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="relative text-sm font-extrabold">商店</span>
        </Link>
        <Link
          to="/puppy/chat"
          className="tap group relative flex flex-col items-start gap-2.5 overflow-hidden rounded-[28px] bg-sky-container p-3.5 text-on-sky-container"
        >
          <span aria-hidden="true" className="pointer-events-none absolute -right-5 -bottom-7 h-20 w-20 rounded-full bg-white/40" />
          <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-lowest/70">
            <MessageCircle className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="relative text-sm font-extrabold">聊天</span>
        </Link>
        <Link
          to="/puppy/feed"
          className="tap group relative flex flex-col items-start gap-2.5 overflow-hidden rounded-[28px] bg-blush-container p-3.5 text-on-blush-container"
        >
          <span aria-hidden="true" className="pointer-events-none absolute -right-5 -bottom-7 h-20 w-20 rounded-full bg-white/40" />
          <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-lowest/70">
            <Sparkles className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="relative text-sm font-extrabold">动态</span>
        </Link>
      </section>

      <CoinTxDialog puppy={user} open={txOpen} onOpenChange={setTxOpen} />

      {statusOpen ? (
        <StatusDialog
          puppyId={user.id}
          current={status}
          open
          onOpenChange={setStatusOpen}
          onDone={reloadStatus}
        />
      ) : null}
    </div>
  );
}
