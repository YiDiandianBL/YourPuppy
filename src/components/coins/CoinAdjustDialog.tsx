import { useState, type FormEvent } from 'react';
import { Coins } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/auth-context';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { adjustCoins } from '@/lib/repo/coins';
import type { IUser } from '@/lib/types';
import CoinActionButton, { type CoinAction } from './CoinActionButton';
import { cn } from '@/lib/utils';

export interface CoinAdjustResult {
  type: CoinAction;
  amount: number;
}

interface CoinAdjustDialogProps {
  puppy: IUser;
  balance: number;
  open: boolean;
  initialType?: CoinAction;
  onOpenChange: (open: boolean) => void;
  onDone?: (result: CoinAdjustResult) => void;
}

export default function CoinAdjustDialog({
  puppy,
  balance,
  open,
  initialType = 'add',
  onOpenChange,
  onDone,
}: CoinAdjustDialogProps) {
  const { user } = useAuth();
  const { offline } = useNetworkStatus();
  const [type, setType] = useState<CoinAction>(initialType);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const amountValue = Number(amount);
  const validAmount = Number.isInteger(amountValue) && amountValue > 0;
  const preview = validAmount ? (type === 'add' ? balance + amountValue : balance - amountValue) : null;
  const canSubmit = validAmount && Boolean(note.trim());

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || submitting) return;
    if (offline) {
      setError('离线时不能加币或扣币，联网后再试');
      return;
    }
    setError('');
    if (!validAmount) {
      setError('请输入大于 0 的整数');
      return;
    }
    if (!note.trim()) {
      setError('写一句为什么，小狗才知道原因');
      return;
    }
    const value = amountValue;
    setSubmitting(true);
    const result = await adjustCoins({
      puppyId: puppy.id,
      operatorId: user.id,
      amount: value,
      type,
      note: note.trim(),
    });
    setSubmitting(false);

    if (result.ok === false) {
      setError(result.message);
      return;
    }
    toast.success(
      type === 'add'
        ? `Good Boy！已为 ${puppy.nickname} 增加 ${value} 币`
        : `Bad Boy…已为 ${puppy.nickname} 扣除 ${value} 币`,
    );
    setAmount('');
    setNote('');
    onOpenChange(false);
    onDone?.({ type, amount: value });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError('');
        onOpenChange(next);
      }}
    >
      <DialogContent
        data-testid="coin-adjust-dialog"
        className="coin-dialog max-h-[92dvh] max-w-sm overflow-y-auto"
      >
        <DialogHeader className="gap-2.5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 -rotate-3 items-center justify-center rounded-[16px] bg-sun text-on-sun shadow-[0_3px_0_rgba(62,31,14,0.14)]"
            >
              <Coins className="h-5 w-5" strokeWidth={2.4} />
            </span>
            <span className="m3-eyebrow text-primary">Puppy coin</span>
          </div>
          <DialogTitle>Good Boy or Bad Boy?</DialogTitle>
          <DialogDescription>
            给 {puppy.nickname} 记一笔，当前余额 {balance} 币；小狗那边会看到全屏动画。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <CoinActionButton
              action="add"
              size="lg"
              selected={type === 'add'}
              aria-pressed={type === 'add'}
              onClick={() => setType('add')}
            />
            <CoinActionButton
              action="deduct"
              size="lg"
              selected={type === 'deduct'}
              aria-pressed={type === 'deduct'}
              onClick={() => setType('deduct')}
            />
          </div>

          <div className="space-y-2.5 rounded-[24px] bg-surface-container-low p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="coin-amount" className="text-[13px] font-extrabold text-on-surface">
                数量
              </Label>
              <span className="text-[11px] font-bold text-on-surface-variant">整数 · 至少 1 币</span>
            </div>
            <Input
              id="coin-amount"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="请输入正整数"
            />
            {preview !== null ? (
              <p className="flex flex-wrap items-baseline gap-1 text-xs font-medium text-on-surface-variant">
                调整后余额：
                <span
                  className={cn(
                    'text-[16px] font-extrabold tabular-nums',
                    preview < 0 ? 'text-error' : 'text-on-surface',
                  )}
                >
                  {preview}
                </span>
                <span>币</span>
                {preview < 0 ? <span className="ml-1 font-bold text-error">（余额不够）</span> : null}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="coin-note" className="text-[13px] font-extrabold text-on-surface">
              为什么{type === 'add' ? '加币' : '扣币'}？<span className="text-error"> *</span>
            </Label>
            <Input
              id="coin-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={40}
              placeholder={type === 'add' ? '例如：今天乖乖吃饭' : '例如：把拖鞋咬坏了'}
            />
            <p className="text-right text-[11px] font-medium tabular-nums text-on-surface-variant">
              {note.trim().length}/40
            </p>
          </div>

          {error ? (
            <p className="rounded-[18px] bg-error-container px-3.5 py-2.5 text-sm font-bold leading-snug text-on-error-container">
              {error}
            </p>
          ) : null}
          {offline ? (
            <p className="rounded-[18px] bg-surface-container-low px-3.5 py-2.5 text-sm font-medium leading-snug text-on-surface-variant">
              离线时只能查看，联网后才能调整金币。
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="submit"
              className={cn(
                'h-12 w-full rounded-full text-[15px] font-extrabold tracking-[-0.01em] shadow-[0_4px_0_rgba(62,31,14,0.16)] disabled:shadow-none',
                type === 'add'
                  ? 'bg-primary text-on-primary hover:bg-primary/90'
                  : 'bg-info text-info-foreground hover:bg-info/90',
                'disabled:bg-surface-container-high disabled:text-on-surface-variant disabled:opacity-100',
              )}
              disabled={offline || submitting || !canSubmit}
            >
              {offline
                ? '离线不可调整'
                : submitting
                ? '提交中…'
                : type === 'add'
                  ? `Good Boy +${amount || 0}`
                  : `Bad Boy −${amount || 0}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
