import { useState } from 'react';
import { Coins, Gift } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { purchaseItem } from '@/lib/repo/items';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import type { IItem } from '@/lib/types';

interface BuyDialogProps {
  item: IItem;
  puppyId: string;
  balance: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}

export default function BuyDialog({
  item,
  puppyId,
  balance,
  open,
  onOpenChange,
  onDone,
}: BuyDialogProps) {
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { offline } = useNetworkStatus();

  const shortage = balance < item.price ? item.price - balance : 0;

  const handleBuy = async () => {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    const result = await purchaseItem(item.id, puppyId);
    setSubmitting(false);

    if (result.ok === false) {
      setError(result.message);
      return;
    }
    toast.success(`兑换成功，还剩 ${result.balance} 币`);
    onOpenChange(false);
    onDone?.();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError('');
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader className="gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-12 w-12 -rotate-3 items-center justify-center rounded-[18px] bg-primary-container text-on-primary-container shadow-[0_3px_0_rgba(62,31,14,0.10)]"
          >
            <Gift className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <DialogTitle>兑换「{item.name}」</DialogTitle>
          <DialogDescription>
            兑换后会先得到一张「待使用」的票，等主人确认使用后生效；主人取消会全额退币。
          </DialogDescription>
        </DialogHeader>

        <div className="relative overflow-hidden rounded-[28px] bg-lemon-container p-4 text-on-lemon-container">
          <span
            aria-hidden="true"
            className="m3-sunburst pointer-events-none absolute -right-12 -top-14 h-44 w-44 text-brand-orange"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-10 -left-8 h-28 w-28 rounded-full bg-surface-container-lowest/40"
          />
          <dl className="relative space-y-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 -rotate-3 items-center justify-center rounded-[20px] bg-sun text-on-sun shadow-[0_4px_0_rgba(62,31,14,0.14)]"
              >
                <Coins className="h-7 w-7" strokeWidth={2.4} />
              </span>
              <div className="min-w-0">
                <dt className="text-[12px] font-extrabold tracking-[0.02em] text-on-lemon-container/80">
                  需要
                </dt>
                <dd className="mt-0.5 text-[32px] font-extrabold leading-none tracking-[-0.05em] tabular-nums text-on-lemon-container">
                  {item.price} 币
                </dd>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[20px] bg-surface-container-lowest/80 px-3.5 py-2.5">
                <dt className="text-[11px] font-bold text-on-lemon-container/80">当前余额</dt>
                <dd className="mt-1 text-[17px] font-extrabold leading-none tabular-nums text-on-lemon-container">
                  {balance} 币
                </dd>
              </div>
              <div
                className={cn(
                  'rounded-[20px] px-3.5 py-2.5',
                  shortage > 0
                    ? 'bg-error-container text-on-error-container'
                    : 'bg-surface-container-lowest/80',
                )}
              >
                <dt
                  className={cn(
                    'text-[11px] font-bold',
                    shortage > 0 ? 'text-on-error-container/80' : 'text-on-lemon-container/80',
                  )}
                >
                  兑换后
                </dt>
                <dd
                  className={cn(
                    'mt-1 text-[17px] font-extrabold leading-none tabular-nums',
                    shortage > 0 ? 'text-on-error-container' : 'text-on-lemon-container',
                  )}
                >
                  {shortage > 0 ? `还差 ${shortage} 币` : `${balance - item.price} 币`}
                </dd>
              </div>
            </div>
          </dl>
        </div>

        {error ? (
          <p className="rounded-[18px] bg-error-container px-3.5 py-2.5 text-sm font-bold leading-snug text-on-error-container">
            {error}
          </p>
        ) : null}
        {offline ? (
          <p className="rounded-[18px] bg-surface-container-low px-3.5 py-2.5 text-sm font-medium leading-snug text-on-surface-variant">
            离线时不能兑换，联网后再试。
          </p>
        ) : null}

        <DialogFooter>
          <Button
            className="h-12 w-full rounded-full text-[15px] font-extrabold shadow-[0_4px_0_rgba(62,31,14,0.16)] disabled:opacity-100 disabled:bg-surface-container-high disabled:text-on-surface-variant disabled:shadow-none"
            onClick={handleBuy}
            disabled={offline || submitting || shortage > 0}
          >
            {offline ? '离线不可兑换' : submitting ? '兑换中…' : shortage > 0 ? '余额不足' : '确认兑换'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
