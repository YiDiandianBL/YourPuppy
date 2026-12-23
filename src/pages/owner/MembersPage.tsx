import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Coins, PawPrint, Plus, Receipt, Users } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import EmptyState from '@/components/common/EmptyState';
import BindDialog from '@/components/pairs/BindDialog';
import IncomingRequests from '@/components/pairs/IncomingRequests';
import CoinAdjustDialog, { type CoinAdjustResult } from '@/components/coins/CoinAdjustDialog';
import CoinActionButton, { type CoinAction } from '@/components/coins/CoinActionButton';
import CoinConfetti, { type ConfettiBurst } from '@/components/coins/CoinConfetti';
import CoinTxDialog from '@/components/coins/CoinTxDialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/auth-context';
import { usePuppyCards } from '@/hooks/useData';
import type { IUser } from '@/lib/types';

interface IAdjustTarget {
  puppy: IUser;
  balance: number;
  type: CoinAction;
}

/** Each puppy gets its own tonal colour block, cycling through the Puppy Pop accents. */
const MEMBER_TONES = [
  {
    header: 'bg-lemon-container text-on-lemon-container',
    tile: 'bg-sun text-on-sun',
  },
  {
    header: 'bg-sky-container text-on-sky-container',
    tile: 'bg-surface-container-lowest text-on-sky-container',
  },
  {
    header: 'bg-blush-container text-on-blush-container',
    tile: 'bg-surface-container-lowest text-on-blush-container',
  },
  {
    header: 'bg-mint-container text-on-mint-container',
    tile: 'bg-surface-container-lowest text-on-mint-container',
  },
  {
    header: 'bg-secondary-container text-on-secondary-container',
    tile: 'bg-surface-container-lowest text-on-secondary-container',
  },
  {
    header: 'bg-primary-container text-on-primary-container',
    tile: 'bg-primary text-on-primary',
  },
];

export default function MembersPage() {
  const { user } = useAuth();
  const { cards, loading, reload } = usePuppyCards(user?.id);
  const [bindOpen, setBindOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<IAdjustTarget | null>(null);
  const [txTarget, setTxTarget] = useState<IUser | null>(null);
  const [burst, setBurst] = useState<ConfettiBurst | null>(null);
  const originRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!burst) return undefined;
    const timer = window.setTimeout(() => setBurst(null), 1200);
    return () => window.clearTimeout(timer);
  }, [burst]);

  if (!user) return null;

  const openAdjust = (
    event: MouseEvent<HTMLButtonElement>,
    puppy: IUser,
    balance: number,
    type: CoinAction,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    originRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    setAdjustTarget({ puppy, balance, type });
  };

  const handleAdjustDone = (result: CoinAdjustResult) => {
    reload();
    if (result.type === 'add') {
      setBurst({ key: Date.now(), x: originRef.current.x, y: originRef.current.y });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="团体成员"
        description="绑定小狗、调整 puppy 币"
        action={
          <Button
            size="sm"
            className="min-h-11 rounded-full px-4 font-extrabold"
            onClick={() => setBindOpen(true)}
          >
            <Plus className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
            绑定小狗
          </Button>
        }
      />

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 px-1 text-[20px] font-extrabold tracking-[-0.025em] text-on-surface">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-secondary-foreground/60" />
          待处理申请
        </h2>
        <IncomingRequests userId={user.id} onChange={reload} />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="flex items-center gap-2 text-[20px] font-extrabold tracking-[-0.025em] text-on-surface">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-brand-orange" />
            我的小狗
          </h2>
          <span className="rounded-full bg-primary-container px-2.5 py-1 text-[11px] font-extrabold leading-none text-on-primary-container">
            {cards.length} 只
          </span>
        </div>

        {loading ? (
          <div className="space-y-3">
            <p className="sr-only">加载中…</p>
            {[0, 1].map((item) => (
              <div
                key={item}
                className="rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-3 shadow-sm"
              >
                <div className="flex items-center gap-3 rounded-[24px] bg-surface-container-low p-3.5">
                  <span className="h-14 w-14 shrink-0 animate-pulse rounded-[20px] bg-surface-container-high" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <span className="block h-4 w-24 animate-pulse rounded-full bg-surface-container-high" />
                    <span className="block h-3 w-32 animate-pulse rounded-full bg-surface-container" />
                  </div>
                  <span className="h-9 w-16 shrink-0 animate-pulse rounded-full bg-surface-container-high" />
                </div>
              </div>
            ))}
          </div>
        ) : cards.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="还没有绑定小狗"
            description="输入小狗的账户名发送申请，对方同意后就会出现在这里。"
            action={
              <Button
                size="sm"
                className="min-h-11 rounded-full px-5 font-extrabold"
                onClick={() => setBindOpen(true)}
              >
                去绑定
              </Button>
            }
          />
        ) : (
          <ul className="space-y-3">
            {cards.map(({ puppy, balance }, index) => {
              const tone = MEMBER_TONES[index % MEMBER_TONES.length];
              return (
                <li
                  key={puppy.id}
                  className="relative overflow-hidden rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-3 shadow-sm"
                >
                  <div
                    className={`relative overflow-hidden rounded-[24px] px-3.5 py-3.5 ${tone.header}`}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-7 -top-10 h-28 w-28 rounded-full bg-surface-container-lowest/40"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-10 -left-6 h-20 w-20 rounded-[44%] bg-surface-container-lowest/25"
                    />
                    <div className="relative flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-14 w-14 shrink-0 -rotate-3 items-center justify-center rounded-[20px] text-[22px] font-extrabold leading-none shadow-[0_3px_0_rgba(62,31,14,0.10)] ${tone.tile}`}
                        >
                          {puppy.nickname.slice(0, 1)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="truncate text-[19px] font-extrabold leading-tight tracking-[-0.03em]">
                              {puppy.nickname}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-lowest/85 px-2.5 py-1 text-[10px] font-extrabold leading-none text-on-surface">
                              <PawPrint className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
                              小狗
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs font-bold opacity-75">
                            {puppy.username}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-lowest/90 px-3 py-1.5 text-on-surface shadow-[0_2px_0_rgba(62,31,14,0.08)]">
                          <Coins className="h-4 w-4 shrink-0 text-primary" strokeWidth={2.4} aria-hidden="true" />
                          <span className="text-[22px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">
                            {balance}
                          </span>
                        </span>
                        <span className="mt-1 pr-1 text-[10px] font-extrabold leading-none tracking-[0.02em] opacity-80">
                          puppy 币
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-[1fr_1fr_auto] items-stretch gap-2">
                    <CoinActionButton
                      action="add"
                      aria-label="Good Boy"
                      onClick={(event) => openAdjust(event, puppy, balance, 'add')}
                    />
                    <CoinActionButton
                      action="deduct"
                      aria-label="Bad Boy"
                      onClick={(event) => openAdjust(event, puppy, balance, 'deduct')}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-[60px] w-11 rounded-full bg-surface-container-high px-0 text-on-surface-variant hover:bg-surface-container-highest"
                      aria-label={`${puppy.nickname} 的流水`}
                      onClick={() => setTxTarget(puppy)}
                    >
                      <Receipt className="h-[18px] w-[18px]" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <BindDialog open={bindOpen} onOpenChange={setBindOpen} mode="owner" onDone={reload} />

      {adjustTarget ? (
        <CoinAdjustDialog
          puppy={adjustTarget.puppy}
          balance={adjustTarget.balance}
          initialType={adjustTarget.type}
          open
          onOpenChange={(open) => {
            if (!open) setAdjustTarget(null);
          }}
          onDone={handleAdjustDone}
        />
      ) : null}

      <CoinConfetti burst={burst} />

      {txTarget ? (
        <CoinTxDialog
          puppy={txTarget}
          open
          onOpenChange={(open) => {
            if (!open) setTxTarget(null);
          }}
        />
      ) : null}
    </div>
  );
}
