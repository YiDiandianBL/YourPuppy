import type { ReactNode } from 'react';
import { PawPrint } from 'lucide-react';

interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Entry experience for login / registration / restore.
 * Oversized type + one tactile paw tile + a soft tonal card replace the old aurora glass.
 */
export default function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <div className="m3-app relative flex min-h-dvh items-center justify-center overflow-hidden px-4 pb-10 pt-[calc(env(safe-area-inset-top,0px)+2rem)]">
      <div className="page-enter relative z-10 w-full max-w-md">
        <div className="mb-7 flex flex-col items-center text-center">
          <span className="relative mb-4 flex h-20 w-20 items-center justify-center overflow-hidden rounded-[28px] bg-primary text-on-primary shadow-[0_6px_0_rgba(62,31,14,0.16)]">
            <span className="m3-sunburst absolute inset-0 text-primary-container" aria-hidden="true" />
            <PawPrint className="relative h-9 w-9" strokeWidth={2.4} aria-hidden="true" />
          </span>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.24em] text-primary">Puppy</p>
          <h1 className="mt-2 text-[40px] font-extrabold leading-none tracking-[-0.055em] text-on-surface">
            {title}
          </h1>
          <p className="mt-3 max-w-xs text-sm font-medium leading-relaxed text-on-surface-variant">
            {description}
          </p>
        </div>

        <div className="relative overflow-hidden rounded-[36px] border border-outline-variant/45 bg-surface-container-lowest p-5 shadow-[0_24px_60px_-32px_rgba(62,31,14,0.38)] sm:p-7">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-14 h-32 w-32 rounded-full bg-secondary-container"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-12 -left-10 h-24 w-24 rounded-[42%] bg-tertiary-container/80"
          />
          <div className="relative">{children}</div>
        </div>
        {footer ? (
          <div className="mt-5 text-center text-sm font-medium text-on-surface-variant">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
