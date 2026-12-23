import { Coins } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CoinBalanceProps {
  balance: number;
  size?: 'sm' | 'lg';
  className?: string;
}

/**
 * Puppy Pop wallet badge: a little sun-yellow coin well plus a bold tabular number.
 * The `sm` variant keeps the number in its own text node so balance assertions stay exact.
 */
export default function CoinBalance({ balance, size = 'sm', className }: CoinBalanceProps) {
  if (size === 'lg') {
    return (
      <div className={cn('flex items-center gap-2.5', className)}>
        <span
          aria-hidden="true"
          className="flex h-11 w-11 -rotate-3 items-center justify-center rounded-[16px] bg-sun text-on-sun shadow-[0_3px_0_rgba(62,31,14,0.14)]"
        >
          <Coins className="h-5 w-5" strokeWidth={2.4} />
        </span>
        <span className="text-4xl font-extrabold leading-none tracking-[-0.05em] tabular-nums text-on-surface">
          {balance}
        </span>
        <span className="text-sm font-bold text-on-surface-variant">puppy 币</span>
      </div>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full bg-surface-container-lowest py-1 pl-1 pr-2.5 text-on-surface shadow-[0_2px_0_rgba(62,31,14,0.07)] ring-1 ring-outline-variant/60',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex h-7 w-7 items-center justify-center rounded-full bg-sun text-on-sun"
      >
        <Coins className="h-4 w-4" strokeWidth={2.5} />
      </span>
      <span className="text-[15px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
        {balance}
      </span>
    </span>
  );
}
