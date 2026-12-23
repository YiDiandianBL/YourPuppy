import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';
import { hideTip, isTipHidden } from '@/lib/tips';
import { cn } from '@/lib/utils';

interface DismissibleTipProps {
  id: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** 可关闭的功能说明：按账号记住，读过后不再打扰。 */
export default function DismissibleTip({ id, icon, children, className }: DismissibleTipProps) {
  const { user } = useAuth();
  const scope = user?.id ?? 'anonymous';
  const [hidden, setHidden] = useState(() => isTipHidden(id, scope));

  if (hidden) return null;

  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-[24px] bg-surface-container-high px-3.5 py-3 text-on-surface-variant',
        className,
      )}
    >
      {icon ? <span className="mt-0.5 shrink-0 text-primary">{icon}</span> : null}
      <div className="min-w-0 flex-1 text-xs leading-relaxed">{children}</div>
      <button
        type="button"
        aria-label="不再显示这条提示"
        className="tap -mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface"
        onClick={() => {
          hideTip(id, scope);
          setHidden(true);
        }}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
