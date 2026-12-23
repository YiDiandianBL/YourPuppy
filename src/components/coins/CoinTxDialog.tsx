import { Coins, Receipt, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import EmptyState from '@/components/common/EmptyState';
import { useCoinTx } from '@/hooks/useData';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/time';
import type { IUser } from '@/lib/types';

interface CoinTxDialogProps {
  puppy: IUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function CoinTxDialog({ puppy, open, onOpenChange }: CoinTxDialogProps) {
  const { records, loading } = useCoinTx(puppy.id, open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader className="gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-11 w-11 -rotate-3 items-center justify-center rounded-[16px] bg-primary-container text-on-primary-container shadow-[0_3px_0_rgba(62,31,14,0.10)]"
          >
            <Receipt className="h-5 w-5" strokeWidth={2.3} />
          </span>
          <DialogTitle>{puppy.nickname} 的积分流水</DialogTitle>
          <DialogDescription>每一笔加币和扣币都会留在这里。</DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="rounded-[22px] bg-surface-container-low px-4 py-6 text-center text-sm font-medium text-on-surface-variant">
            加载中…
          </p>
        ) : records.length === 0 ? (
          <EmptyState
            icon={<Coins className="h-5 w-5" aria-hidden="true" />}
            title="还没有积分记录"
            description="主人给这只小狗加币或扣币后，记录会显示在这里。"
          />
        ) : (
          <ul className="space-y-2">
            {records.map((record) => {
              const add = record.type === 'add';
              return (
                <li
                  key={record.id}
                  className="flex items-start justify-between gap-3 rounded-[22px] bg-surface-container-low px-3.5 py-3"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                        add
                          ? 'bg-lemon-container text-on-lemon-container'
                          : 'bg-sky-container text-on-sky-container',
                      )}
                    >
                      {add ? (
                        <TrendingUp className="h-4 w-4" strokeWidth={2.6} />
                      ) : (
                        <TrendingDown className="h-4 w-4" strokeWidth={2.6} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold leading-snug text-on-surface">
                        {record.type === 'add' ? '加币' : '扣币'}
                        {record.note ? ` · ${record.note}` : ''}
                      </p>
                      <p className="mt-1 text-xs font-medium leading-relaxed text-on-surface-variant">
                        {record.operatorNickname} · {formatDateTime(record.createdAt)} · 余额{' '}
                        {record.balanceAfter}
                      </p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2.5 py-1 text-[15px] font-extrabold leading-none tabular-nums',
                      add
                        ? 'bg-lemon-container text-on-lemon-container'
                        : 'bg-sky-container text-on-sky-container',
                    )}
                  >
                    {record.type === 'add' ? '+' : '-'}
                    {record.amount}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
