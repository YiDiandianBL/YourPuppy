import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

/** Expressive empty state: a soft tonal "stage" with a shape-backed icon. */
export default function EmptyState({ title, description, action, icon, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'relative flex flex-col items-center justify-center overflow-hidden rounded-[32px] border border-outline-variant/60 bg-surface-container px-6 py-10 text-center',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-secondary-container/80"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 -left-8 h-24 w-24 rounded-[40%] bg-primary-container/80"
      />
      {icon ? (
        <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-[22px] bg-primary-container text-on-primary-container [&_svg]:h-6 [&_svg]:w-6">
          {icon}
        </div>
      ) : null}
      <p className="relative text-base font-extrabold tracking-[-0.02em] text-on-surface">{title}</p>
      {description ? (
        <p className="relative mt-1.5 max-w-xs text-[13px] leading-relaxed text-on-surface-variant">
          {description}
        </p>
      ) : null}
      {action ? <div className="relative mt-5">{action}</div> : null}
    </div>
  );
}
