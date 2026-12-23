import type { ButtonHTMLAttributes } from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

export type CoinAction = 'add' | 'deduct';

interface CoinActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  action: CoinAction;
  selected?: boolean;
  size?: 'sm' | 'lg';
}

/**
 * 加币 / 扣币主按钮（Material 3 Expressive）：
 * - 左侧圆形硬币井用「＋ / －」明确方向，不依赖颜色区分
 * - 主标题下面补一行「加币 · 做得好」/「扣币 · 下次加油」
 * - Good Boy 用暖橙 tonal 色块，Bad Boy 用天空蓝 tonal 色块；选中后切成饱和主色并上浮
 * - 不再渲染液态玻璃层，改用纯色块 + 圆形装饰 + 大圆角
 */
export default function CoinActionButton({
  action,
  selected = false,
  size = 'sm',
  className,
  ...props
}: CoinActionButtonProps) {
  const good = action === 'add';
  const large = size === 'lg';

  return (
    <button
      type="button"
      data-action={action}
      data-selected={selected ? 'true' : undefined}
      className={cn(
        'tap relative flex min-h-[60px] min-w-0 items-center justify-center gap-2 overflow-hidden rounded-[24px] border-[1.5px] px-2.5 py-2 text-left transition-[transform,box-shadow,background-color,color] duration-200',
        large && 'min-h-[112px] flex-col gap-1.5 rounded-[28px] px-2 py-3 text-center',
        good
          ? selected
            ? 'border-primary bg-primary text-on-primary shadow-[0_4px_0_rgba(62,31,14,0.18)]'
            : 'border-primary/10 bg-primary-container text-on-primary-container'
          : selected
            ? 'border-info bg-info text-info-foreground shadow-[0_4px_0_rgba(15,40,70,0.2)]'
            : 'border-on-sky-container/10 bg-sky-container text-on-sky-container',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -right-3 -top-4 h-14 w-14 rounded-full',
          good
            ? selected
              ? 'bg-sun/25'
              : 'bg-surface-container-lowest/55'
            : 'bg-surface-container-lowest/55',
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          'relative z-10 flex shrink-0 items-center justify-center rounded-full',
          large ? 'h-11 w-11' : 'h-8 w-8',
          good
            ? selected
              ? 'bg-sun text-on-sun'
              : 'bg-primary text-on-primary'
            : 'bg-surface-container-lowest text-on-sky-container',
        )}
      >
        {good ? (
          <Plus className={large ? 'h-5 w-5' : 'h-4 w-4'} strokeWidth={3.2} />
        ) : (
          <Minus className={large ? 'h-5 w-5' : 'h-4 w-4'} strokeWidth={3.2} />
        )}
      </span>
      <span
        className={cn(
          'relative z-10 flex min-w-0 flex-col leading-none',
          large ? 'items-center text-center' : 'items-start',
        )}
      >
        <span
          className={cn(
            'font-extrabold tracking-[-0.025em]',
            large ? 'text-[19px]' : 'text-[14px]',
          )}
        >
          {good ? 'Good Boy' : 'Bad Boy'}
        </span>
        <span
          className={cn(
            'mt-1 whitespace-nowrap font-bold tracking-[-0.01em]',
            large ? 'text-[11px]' : 'text-[9px]',
            good
              ? selected
                ? 'text-on-primary/85'
                : 'text-on-primary-container/75'
              : selected
                ? 'text-info-foreground/80'
                : 'text-on-sky-container/75',
          )}
        >
          {good ? '加币 · 做得好' : '扣币 · 下次加油'}
        </span>
      </span>
    </button>
  );
}
