import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Coins,
  Gift,
  Heart,
  IceCreamCone,
  Popcorn,
  Receipt,
  ShoppingBag,
  Sparkles,
  Star,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import EmptyState from '@/components/common/EmptyState';
import CoinBalance from '@/components/coins/CoinBalanceBadge';
import BuyDialog from '@/components/store/BuyDialog';
import {
  RedemptionTicket,
  TICKET_TEAR_DURATION_MS,
  TicketTearOverlay,
} from '@/components/store/RedemptionTicket';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/auth-context';
import { usePuppyRedemptions, usePuppyStore } from '@/hooks/useData';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { canBuy, isSoldOut, itemDisplayStatus } from '@/lib/rules';
import { todayString } from '@/lib/time';
import type { IItem, IRedemption } from '@/lib/types';

/** Puppy Pop reward tones: each reward card gets a colourful icon well + soft blob. */
const REWARD_TONES = [
  {
    well: 'bg-primary-container text-on-primary-container',
    blob: 'bg-primary-container/70',
    icon: Gift,
  },
  {
    well: 'bg-secondary-container text-on-secondary-container',
    blob: 'bg-secondary-container/80',
    icon: Sparkles,
  },
  {
    well: 'bg-tertiary-container text-on-tertiary-container',
    blob: 'bg-tertiary-container/80',
    icon: Star,
  },
  {
    well: 'bg-sky-container text-on-sky-container',
    blob: 'bg-sky-container/80',
    icon: Heart,
  },
  {
    well: 'bg-blush-container text-on-blush-container',
    blob: 'bg-blush-container/80',
    icon: Popcorn,
  },
  {
    well: 'bg-lemon-container text-on-lemon-container',
    blob: 'bg-lemon-container/80',
    icon: IceCreamCone,
  },
];

export default function PuppyStorePage() {
  const { user } = useAuth();
  const { items, balance, hasOwner, loading, reload } = usePuppyStore(user?.id);
  const { redemptions, reload: reloadRedemptions } = usePuppyRedemptions(user?.id);
  const [buying, setBuying] = useState<IItem | null>(null);
  const [tearTicket, setTearTicket] = useState<IRedemption | null>(null);
  const previousStatuses = useRef<Map<string, IRedemption['status']> | null>(null);
  const { offline } = useNetworkStatus();

  const ownedCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of redemptions) {
      if (row.status === 'pending' || row.status === 'used') {
        map.set(row.itemId, (map.get(row.itemId) ?? 0) + 1);
      }
    }
    return map;
  }, [redemptions]);

  // 主人核销后，轮询会把 pending 变成 used；这里只对「刚刚变成已使用」的票播放一次撕票动画。
  useEffect(() => {
    if (previousStatuses.current === null) {
      previousStatuses.current = new Map(redemptions.map((row) => [row.id, row.status]));
      return;
    }
    const last = previousStatuses.current;
    const justUsed = redemptions.find(
      (row) => row.status === 'used' && last.get(row.id) === 'pending',
    );
    previousStatuses.current = new Map(redemptions.map((row) => [row.id, row.status]));
    if (justUsed) setTearTicket(justUsed);
  }, [redemptions]);

  useEffect(() => {
    if (!tearTicket) return;
    const timer = window.setTimeout(() => setTearTicket(null), TICKET_TEAR_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [tearTicket]);

  if (!user) return null;

  const today = todayString();

  return (
    <div className="space-y-6">
      <PageHeader
        title="主人的商店"
        description="用 puppy 币兑换主人准备的奖励"
        action={<CoinBalance balance={balance} />}
      />

      {!hasOwner && !loading ? (
        <EmptyState
          icon={<Coins className="h-5 w-5" aria-hidden="true" />}
          title="还没有绑定主人"
          description="绑定主人后，就能看到主人的商店。"
          action={
            <Button size="sm" className="h-11 rounded-full px-5" asChild>
              <Link to="/puppy/profile">去绑定主人</Link>
            </Button>
          }
        />
      ) : loading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1].map((skeleton) => (
            <div
              key={skeleton}
              className="relative overflow-hidden rounded-[30px] border border-outline-variant/50 bg-surface-container-lowest p-4"
            >
              <div className="flex items-start gap-3">
                <span className="h-14 w-14 animate-pulse rounded-[20px] bg-surface-container-high" />
                <div className="flex-1 space-y-2">
                  <span className="block h-4 w-28 animate-pulse rounded-full bg-surface-container-high" />
                  <span className="block h-3 w-40 animate-pulse rounded-full bg-surface-container" />
                  <span className="block h-3 w-24 animate-pulse rounded-full bg-surface-container" />
                </div>
              </div>
            </div>
          ))}
          <span className="sr-only">加载中…</span>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="h-5 w-5" aria-hidden="true" />}
          title="商店还没有上架物品"
          description="等主人上架奖励后，这里就会出现可以兑换的东西。"
        />
      ) : (
        <section className="space-y-3" aria-labelledby="puppy-rewards-title">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 items-center justify-center rounded-[10px] bg-tertiary-container text-on-tertiary-container"
              >
                <ShoppingBag className="h-4 w-4" strokeWidth={2.4} />
              </span>
              <h2
                id="puppy-rewards-title"
                className="text-[20px] font-extrabold tracking-[-0.025em] text-on-surface"
              >
                可以兑换
              </h2>
            </div>
            <span className="rounded-full bg-surface-container-high px-2.5 py-1 text-[11px] font-extrabold text-on-surface-variant">
              共 {items.length} 件
            </span>
          </div>

          <ul className="space-y-3">
            {items.map((item, index) => {
              const status = itemDisplayStatus(item, today);
              const expired = status === 'expired';
              const soldOut = isSoldOut(item);
              const count = ownedCount.get(item.id) ?? 0;
              const limitReached = item.perPuppyLimit !== null
                && item.perPuppyLimit !== undefined
                && count >= item.perPuppyLimit;
              const check = canBuy(item, balance, today, { ownedCount: count });
              const tone = REWARD_TONES[index % REWARD_TONES.length];
              const ToneIcon = tone.icon;
              return (
                <li
                  key={item.id}
                  className="relative overflow-hidden rounded-[30px] border border-outline-variant/50 bg-surface-container-lowest p-4 shadow-[0_2px_0_rgba(62,31,14,0.05)]"
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full ${tone.blob}`}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-20 top-4 h-2.5 w-2.5 rounded-full bg-sun"
                  />

                  <div className="relative flex items-start gap-3">
                    <span
                      className={`flex h-14 w-14 shrink-0 -rotate-3 items-center justify-center rounded-[20px] shadow-[0_3px_0_rgba(62,31,14,0.10)] ${tone.well}`}
                    >
                      <ToneIcon className="h-7 w-7" strokeWidth={2.2} aria-hidden="true" />
                    </span>

                    <div className="min-w-0 flex-1 pt-0.5">
                      <h3 className="truncate text-[18px] font-extrabold leading-snug tracking-[-0.025em] text-on-surface">
                        {item.name}
                      </h3>
                      <p className="mt-1 text-xs font-medium leading-relaxed text-on-surface-variant">
                        有效期至 {item.expiresAt}
                        {item.stock !== null && item.stock !== undefined ? ` · 剩 ${item.stock} 份` : ''}
                      </p>
                      {item.perPuppyLimit !== null && item.perPuppyLimit !== undefined ? (
                        <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-on-surface-variant">
                          每人限兑 {item.perPuppyLimit} 次，你已兑 {count} 次
                        </p>
                      ) : null}

                      {expired || soldOut || limitReached ? (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {expired ? (
                            <Badge
                              variant="outline"
                              className="border-transparent bg-surface-container-high text-on-surface-variant"
                            >
                              已过期
                            </Badge>
                          ) : null}
                          {soldOut && !expired ? (
                            <Badge
                              variant="outline"
                              className="border-transparent bg-blush-container text-on-blush-container"
                            >
                              已售罄
                            </Badge>
                          ) : null}
                          {limitReached && !soldOut ? (
                            <Badge
                              variant="outline"
                              className="border-transparent bg-secondary-container text-on-secondary-container"
                            >
                              已兑满
                            </Badge>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="relative mt-4 flex items-center justify-between gap-3 rounded-[22px] bg-surface-container-low px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sun text-on-sun shadow-[0_2px_0_rgba(62,31,14,0.10)]"
                      >
                        <Coins className="h-4 w-4" strokeWidth={2.5} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10.5px] font-bold leading-none tracking-[0.02em] text-on-surface-variant">
                          兑换价
                        </p>
                        <p className="mt-1 text-[26px] font-extrabold leading-none tracking-[-0.045em] tabular-nums text-on-surface">
                          {item.price} 币
                        </p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      disabled={!check.ok || offline}
                      onClick={() => setBuying(item)}
                      className="h-11 shrink-0 rounded-full px-5 text-[14px] font-extrabold shadow-[0_3px_0_rgba(62,31,14,0.16)] disabled:bg-surface-container-highest disabled:text-on-surface-variant disabled:opacity-100 disabled:shadow-none"
                    >
                      {expired
                        ? '已过期'
                        : soldOut
                          ? '已售罄'
                          : limitReached
                            ? '已兑满'
                            : check.reason === 'insufficient'
                              ? '余额不足'
                              : offline
                                ? '离线'
                                : '兑换'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="puppy-ticket-title">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-[10px] bg-secondary-container text-on-secondary-container"
            >
              <Receipt className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <h2
              id="puppy-ticket-title"
              className="text-[20px] font-extrabold tracking-[-0.025em] text-on-surface"
            >
              我的票夹
            </h2>
          </div>
          {redemptions.length > 0 ? (
            <span className="rounded-full bg-surface-container-high px-2.5 py-1 text-[11px] font-extrabold text-on-surface-variant">
              共 {redemptions.length} 张
            </span>
          ) : null}
        </div>
        {redemptions.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-5 w-5" aria-hidden="true" />}
            title="还没有兑换记录"
            description="兑换成功后，会在这里得到一张小票，等主人确认使用。"
          />
        ) : (
          <ul className="space-y-3">
            {redemptions.map((row) => (
              <li key={row.id}>
                <RedemptionTicket redemption={row} role="puppy" />
              </li>
            ))}
          </ul>
        )}
      </section>

      {buying ? (
        <BuyDialog
          item={buying}
          puppyId={user.id}
          balance={balance}
          open
          onOpenChange={(open) => {
            if (!open) setBuying(null);
          }}
          onDone={() => {
            reload();
            reloadRedemptions();
          }}
        />
      ) : null}

      {tearTicket ? (
        <TicketTearOverlay redemption={tearTicket} onDone={() => setTearTicket(null)} />
      ) : null}
    </div>
  );
}
