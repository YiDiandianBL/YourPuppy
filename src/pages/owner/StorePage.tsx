import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Gift,
  Heart,
  IceCreamCone,
  PackageOpen,
  Pencil,
  Plus,
  Popcorn,
  Receipt,
  RotateCcw,
  Sparkles,
  Star,
  Store,
  Ticket,
  Trash2,
  WifiOff,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import EmptyState from '@/components/common/EmptyState';
import DismissibleTip from '@/components/common/DismissibleTip';
import ItemFormDialog from '@/components/store/ItemFormDialog';
import {
  RedemptionTicket,
  TICKET_TEAR_DURATION_MS,
  TicketTearOverlay,
} from '@/components/store/RedemptionTicket';
import { Badge } from '@/components/ui/badge';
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
import { useOwnerItems, useOwnerRedemptions } from '@/hooks/useData';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { cancelRedemption, deleteItem, setItemStatus, useRedemption as markRedemptionUsed } from '@/lib/repo/items';
import { isSoldOut, itemDisplayStatus } from '@/lib/rules';
import { todayString } from '@/lib/time';
import type { IItem, IRedemption } from '@/lib/types';

const STATUS_TEXT: Record<'active' | 'expired' | 'removed', string> = {
  active: '在售',
  expired: '已过期',
  removed: '已下架',
};

/** Puppy Pop shelf tones: each listing gets a colourful icon well + soft blob. */
const SHELF_TONES = [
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

export default function OwnerStorePage() {
  const { user } = useAuth();
  const { items, loading, reload } = useOwnerItems(user?.id);
  const { redemptions, reload: reloadRedemptions } = useOwnerRedemptions(user?.id);
  const { offline } = useNetworkStatus();
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<IItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [useTarget, setUseTarget] = useState<IRedemption | null>(null);
  const [cancelTarget, setCancelTarget] = useState<IRedemption | null>(null);
  const [acting, setActing] = useState(false);
  const [tearTicket, setTearTicket] = useState<IRedemption | null>(null);
  // 等确认弹窗（200ms 退场）完全收起再开始撕票，否则弹窗遮罩会把票糊住
  const tearStartTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (tearStartTimer.current) window.clearTimeout(tearStartTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!tearTicket) return;
    const timer = window.setTimeout(() => {
      setTearTicket(null);
      toast.success('已核销，票根收好啦');
    }, TICKET_TEAR_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [tearTicket]);

  if (!user) return null;

  const today = todayString();
  const pendingCount = redemptions.filter((row) => row.status === 'pending').length;

  const openForm = () => {
    if (offline) {
      toast.error('离线时只能查看，联网后再上架');
      return;
    }
    setEditingItem(null);
    setFormOpen(true);
  };

  const openEdit = (item: IItem) => {
    if (offline) {
      toast.error('离线时只能查看，联网后再编辑');
      return;
    }
    setEditingItem(item);
    setFormOpen(true);
  };

  const toggleStatus = async (item: IItem) => {
    if (busyId || offline) return;
    setBusyId(item.id);
    const next = item.status === 'active' ? 'removed' : 'active';
    const result = await setItemStatus(item.id, user.id, next);
    setBusyId(null);
    if (result.ok === false) {
      toast.error(result.message ?? '操作失败');
      return;
    }
    toast.success(next === 'active' ? '已重新上架' : '已下架');
    reload();
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    if (offline) {
      toast.error('离线时不能删除，联网后再试');
      return;
    }
    setDeleting(true);
    const result = await deleteItem(deleteTarget.id);
    setDeleting(false);
    if (result.ok === false) {
      toast.error(result.message ?? '删除失败');
      return;
    }
    toast.success(`已删除「${deleteTarget.name}」`);
    setDeleteTarget(null);
    reload();
    reloadRedemptions();
  };

  const confirmUse = async () => {
    if (!useTarget || acting) return;
    if (offline) {
      toast.error('离线时不能核销，联网后再试');
      return;
    }
    const target = useTarget;
    setActing(true);
    const result = await markRedemptionUsed(target.id);
    setActing(false);
    if (result.ok === false) {
      toast.error(result.message);
      return;
    }
    setUseTarget(null);
    reloadRedemptions();
    if (tearStartTimer.current) window.clearTimeout(tearStartTimer.current);
    tearStartTimer.current = window.setTimeout(() => setTearTicket(result.redemption), 220);
  };

  const confirmCancel = async () => {
    if (!cancelTarget || acting) return;
    if (offline) {
      toast.error('离线时不能取消，联网后再试');
      return;
    }
    const target = cancelTarget;
    setActing(true);
    const result = await cancelRedemption(target.id);
    setActing(false);
    if (result.ok === false) {
      toast.error(result.message);
      return;
    }
    toast.success(`已取消「${target.itemName}」，${target.price} 币已退回`);
    setCancelTarget(null);
    reloadRedemptions();
    reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="我的商店"
        description="上架小狗可以用 puppy 币兑换的奖励"
        action={
          <Button
            onClick={openForm}
            disabled={offline}
            className="h-12 gap-2 rounded-full bg-primary pl-2 pr-5 text-[15px] font-extrabold text-on-primary shadow-[0_4px_0_rgba(62,31,14,0.18)] hover:bg-primary/90 disabled:shadow-none"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-sun text-on-sun"
            >
              <Plus strokeWidth={3} aria-hidden="true" />
            </span>
            {offline ? '离线' : '上架'}
          </Button>
        }
      />

      <section className="space-y-3" aria-labelledby="owner-shelf-title">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-[10px] bg-primary-container text-on-primary-container"
            >
              <Store className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <h2
              id="owner-shelf-title"
              className="text-[20px] font-extrabold tracking-[-0.025em] text-on-surface"
            >
              货架
            </h2>
          </div>
          {!loading && items.length > 0 ? (
            <span className="rounded-full bg-surface-container-high px-2.5 py-1 text-[11px] font-extrabold text-on-surface-variant">
              共 {items.length} 件
            </span>
          ) : null}
        </div>

        {loading ? (
          <div className="space-y-3" aria-busy="true">
            {[0, 1].map((skeleton) => (
              <div
                key={skeleton}
                className="relative overflow-hidden rounded-[30px] border border-outline-variant/50 bg-surface-container-lowest p-4"
              >
                <div className="flex items-start gap-3">
                  <span className="h-12 w-12 animate-pulse rounded-[18px] bg-surface-container-high" />
                  <div className="flex-1 space-y-2">
                    <span className="block h-3.5 w-28 animate-pulse rounded-full bg-surface-container-high" />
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
            icon={<Store className="h-5 w-5" aria-hidden="true" />}
            title="货架还是空的"
            description="上架一个奖励，比如「一起看一场电影」，让小狗用 puppy 币来换。"
            action={
              <Button
                onClick={openForm}
                disabled={offline}
                className="h-11 rounded-full px-5"
              >
                {offline ? '离线不可上架' : '上架第一个物品'}
              </Button>
            }
          />
        ) : (
          <ul className="space-y-3">
            {items.map((item, index) => {
              const status = itemDisplayStatus(item, today);
              const soldOut = status === 'active' && isSoldOut(item);
              const tone = SHELF_TONES[index % SHELF_TONES.length];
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
                      className={`flex h-12 w-12 shrink-0 -rotate-3 items-center justify-center rounded-[18px] shadow-[0_3px_0_rgba(62,31,14,0.10)] ${tone.well}`}
                    >
                      <ToneIcon className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="min-w-0 flex-1 truncate pt-0.5 text-[17px] font-extrabold leading-snug tracking-[-0.025em] text-on-surface">
                          {item.name}
                        </h3>
                        <span className="inline-flex shrink-0 items-center rounded-full bg-primary px-3 py-1.5 text-[14px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-on-primary shadow-[0_2px_0_rgba(62,31,14,0.12)]">
                          {item.price} 币
                        </span>
                      </div>

                      <p className="mt-1.5 text-xs font-medium leading-relaxed text-on-surface-variant">
                        有效期至 {item.expiresAt}
                        {item.stock !== null && item.stock !== undefined
                          ? ` · 库存 ${item.stock}`
                          : ' · 库存不限'}
                        {item.perPuppyLimit !== null && item.perPuppyLimit !== undefined
                          ? ` · 每人限兑 ${item.perPuppyLimit} 次`
                          : ''}
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {soldOut && status === 'active' ? (
                          <Badge
                            variant="outline"
                            className="border-transparent bg-blush-container text-on-blush-container"
                          >
                            已售罄
                          </Badge>
                        ) : (
                          <>
                            <Badge
                              variant="outline"
                              className={
                                status === 'active'
                                  ? 'border-transparent bg-tertiary-container text-on-tertiary-container'
                                  : 'border-transparent bg-surface-container-high text-on-surface-variant'
                              }
                            >
                              {STATUS_TEXT[status]}
                            </Badge>
                            {soldOut ? (
                              <Badge
                                variant="outline"
                                className="border-transparent bg-blush-container text-on-blush-container"
                              >
                                已售罄
                              </Badge>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="relative mt-3.5 flex flex-wrap items-center gap-2 border-t border-dashed border-outline-variant/60 pt-3.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-11 rounded-full bg-secondary-container px-4 text-[13px] font-extrabold text-on-secondary-container hover:bg-secondary-container/75"
                      disabled={busyId === item.id || offline}
                      onClick={() => openEdit(item)}
                    >
                      <Pencil className="mr-0.5 h-3.5 w-3.5" aria-hidden="true" />
                      {offline ? '离线' : '编辑'}
                    </Button>
                    {item.status === 'active' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-11 rounded-full bg-surface-container-high px-4 text-[13px] font-extrabold text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface"
                        disabled={busyId === item.id || offline}
                        onClick={() => toggleStatus(item)}
                      >
                        {offline ? '离线' : '下架'}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-11 rounded-full bg-surface-container-high px-4 text-[13px] font-extrabold text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface"
                        disabled={busyId === item.id || offline}
                        onClick={() => toggleStatus(item)}
                      >
                        {offline ? '离线' : '重新上架'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto h-11 rounded-full px-3.5 text-[13px] font-extrabold text-error hover:bg-error-container/70 hover:text-on-error-container"
                      disabled={busyId === item.id || offline}
                      onClick={() => setDeleteTarget(item)}
                    >
                      <Trash2 className="mr-0.5 h-3.5 w-3.5" aria-hidden="true" />
                      删除
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="owner-ticket-title">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-[10px] bg-secondary-container text-on-secondary-container"
            >
              <Ticket className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <h2
              id="owner-ticket-title"
              className="text-[20px] font-extrabold tracking-[-0.025em] text-on-surface"
            >
              小狗的票夹
            </h2>
          </div>
          {pendingCount > 0 ? (
            <Badge className="border-transparent bg-tertiary-container text-on-tertiary-container">
              {pendingCount} 张待使用
            </Badge>
          ) : null}
        </div>
        {redemptions.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-5 w-5" aria-hidden="true" />}
            title="还没有小狗来兑换"
            description="小狗兑换后会在这里留下票根，包含当时的价格和兑换时间。"
          />
        ) : (
          <ul className="space-y-3">
            {redemptions.map((row) => (
              <li key={row.id}>
                <RedemptionTicket
                  redemption={row}
                  role="owner"
                  busy={acting || offline}
                  onUse={setUseTarget}
                  onCancel={setCancelTarget}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {offline ? (
        <p className="flex items-start gap-2 rounded-[22px] bg-lemon-container px-4 py-3 text-xs font-bold leading-relaxed text-on-lemon-container">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          离线时只能查看货架和票夹，联网后才能上架、核销或取消。
        </p>
      ) : null}

      <DismissibleTip id="owner-store-delete" className="text-xs">
        <PackageOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        删除只会移除货架上的物品，已经兑换的票根会保留当时的价格；待使用的票仍可核销或取消。
      </DismissibleTip>

      <ItemFormDialog
        key={formOpen ? (editingItem?.id ?? 'new') : 'closed'}
        ownerId={user.id}
        item={editingItem}
        open={formOpen}
        onOpenChange={(next) => {
          setFormOpen(next);
          if (!next) setEditingItem(null);
        }}
        onDone={() => {
          reload();
          reloadRedemptions();
        }}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!next && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader className="gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 -rotate-3 items-center justify-center rounded-[18px] bg-error-container text-on-error-container shadow-[0_3px_0_rgba(62,31,14,0.10)]"
            >
              <Trash2 className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <AlertDialogTitle>删除「{deleteTarget?.name}」？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后这件物品会从货架和你的物品列表里消失，小狗不能再兑换。已经兑换过的记录和价格仍会保留。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting} className="h-12 rounded-full border-outline-variant text-on-surface hover:bg-surface-container-high sm:flex-1">
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="h-12 rounded-full bg-error text-on-error hover:bg-error/90 sm:flex-1"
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

      <AlertDialog
        open={Boolean(useTarget)}
        onOpenChange={(next) => {
          if (!next && !acting) setUseTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader className="gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 -rotate-3 items-center justify-center rounded-[18px] bg-tertiary-container text-on-tertiary-container shadow-[0_3px_0_rgba(62,31,14,0.10)]"
            >
              <Ticket className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <AlertDialogTitle>撕下「{useTarget?.itemName}」的票根？</AlertDialogTitle>
            <AlertDialogDescription>
              确认后这张票会变成「已使用」，不能撤回。{useTarget?.puppyNickname} 那边会同步看到。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={acting} className="h-12 rounded-full border-outline-variant text-on-surface hover:bg-surface-container-high sm:flex-1">
              再想想
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={acting}
              className="h-12 rounded-full sm:flex-1"
              onClick={(event) => {
                event.preventDefault();
                void confirmUse();
              }}
            >
              {acting ? '核销中…' : '确认使用'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(next) => {
          if (!next && !acting) setCancelTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader className="gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 -rotate-3 items-center justify-center rounded-[18px] bg-secondary-container text-on-secondary-container shadow-[0_3px_0_rgba(62,31,14,0.10)]"
            >
              <RotateCcw className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <AlertDialogTitle>取消「{cancelTarget?.itemName}」？</AlertDialogTitle>
            <AlertDialogDescription>
              取消后票会变成「已取消」，{cancelTarget?.price ?? 0} puppy 币会全额退回给
              {cancelTarget?.puppyNickname}；如果这件物品有库存，也会退回 1 份。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={acting} className="h-12 rounded-full border-outline-variant text-on-surface hover:bg-surface-container-high sm:flex-1">
              保留这张票
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={acting}
              className="h-12 rounded-full bg-error text-on-error hover:bg-error/90 sm:flex-1"
              onClick={(event) => {
                event.preventDefault();
                void confirmCancel();
              }}
            >
              {acting ? '取消中…' : '取消并退币'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {tearTicket ? (
        <TicketTearOverlay
          redemption={tearTicket}
          onDone={() => {
            setTearTicket(null);
            toast.success('已核销，票根收好啦');
          }}
        />
      ) : null}
    </div>
  );
}
