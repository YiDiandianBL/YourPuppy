import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

/**
 * Expressive page title: oversized display type with a playful two-shape motif.
 * Keeps the h1 text untouched for screen readers and existing tests.
 */
export default function PageHeader({ title, description, action }: PageHeaderProps) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <span className="mb-2.5 flex items-center gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-brand-orange" />
          <span className="h-2.5 w-7 rounded-full bg-secondary" />
          <span className="h-2.5 w-2.5 rounded-full bg-tertiary-container" />
        </span>
        <h1 className="text-[34px] font-extrabold leading-[1.04] tracking-[-0.05em] text-on-surface">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-md text-[14px] font-medium leading-relaxed text-on-surface-variant">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0 pb-0.5">{action}</div> : null}
    </div>
  );
}
