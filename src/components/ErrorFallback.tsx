import { PawPrint, RefreshCw } from 'lucide-react';
import type { FallbackProps } from 'react-error-boundary';
import { Button } from '@/components/ui/button';

export function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  return (
    <div className="m3-app relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-5 py-10 text-center">
      <div className="page-enter relative z-10 w-full max-w-md">
        <span className="relative mx-auto mb-5 flex h-20 w-20 rotate-[-4deg] items-center justify-center overflow-hidden rounded-[28px] bg-primary text-on-primary shadow-[0_6px_0_rgba(62,31,14,0.16)]">
          <span className="m3-sunburst absolute inset-0 text-primary-container" aria-hidden="true" />
          <PawPrint className="relative h-9 w-9" strokeWidth={2.4} aria-hidden="true" />
        </span>
        <p className="text-[11px] font-extrabold uppercase tracking-[0.24em] text-primary">Oops</p>
        <h1 className="mt-2 text-[34px] font-extrabold leading-[1.05] tracking-[-0.05em] text-on-surface">
          页面出错了
        </h1>
        <p className="mx-auto mt-2 max-w-xs text-sm font-medium leading-relaxed text-on-surface-variant">
          别担心，你的数据还在服务器上。可以点下面再试一次。
        </p>
        <pre className="mt-5 max-h-40 max-w-full overflow-auto rounded-[22px] border border-outline-variant/55 bg-surface-container-low p-4 text-left font-mono text-xs leading-relaxed text-on-surface-variant">
          {error instanceof Error ? error.message : String(error)}
        </pre>
        <Button type="button" className="mt-5 min-h-12 px-8 font-extrabold" onClick={resetErrorBoundary}>
          <RefreshCw className="h-[18px] w-[18px]" aria-hidden="true" />
          重试
        </Button>
      </div>
    </div>
  );
}
