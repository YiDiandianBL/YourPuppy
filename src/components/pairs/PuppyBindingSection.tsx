import { useState } from 'react';
import { toast } from 'sonner';
import { Check, HeartHandshake, Link2, X } from 'lucide-react';
import BindDialog from '@/components/pairs/BindDialog';
import IncomingRequests from '@/components/pairs/IncomingRequests';
import { Button } from '@/components/ui/button';
import { useOutgoingRequests, usePairOwner } from '@/hooks/useData';
import { cancelRequest } from '@/lib/repo/pairs';
import { formatRelativeTime } from '@/lib/time';
import type { IUser } from '@/lib/types';

interface PuppyBindingSectionProps {
  user: IUser;
}

export default function PuppyBindingSection({ user }: PuppyBindingSectionProps) {
  const { owner, loading, reload } = usePairOwner(user.id);
  const { requests, reload: reloadOutgoing } = useOutgoingRequests(user.id);
  const [bindOpen, setBindOpen] = useState(false);

  const refresh = () => {
    reload();
    reloadOutgoing();
  };

  const handleCancel = async (requestId: string) => {
    const result = await cancelRequest(requestId, user.id);
    if (result.ok === false) {
      toast.error(result.message);
      return;
    }
    toast.success('已撤回申请');
    reloadOutgoing();
  };

  return (
    <section className="relative overflow-hidden rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-5 shadow-sm">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-9 -top-11 h-32 w-32 rounded-full bg-secondary-container/80"
      />
      <span
        aria-hidden="true"
        className="m3-sunburst absolute -right-12 -top-14 h-44 w-44 text-tertiary-container"
      />

      <div className="relative flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 -rotate-3 items-center justify-center rounded-[18px] bg-secondary text-secondary-foreground shadow-[0_3px_0_rgba(62,31,14,0.08)]">
            <HeartHandshake className="h-5 w-5" strokeWidth={2.3} aria-hidden="true" />
          </span>
          <h2 className="truncate text-[20px] font-extrabold tracking-[-0.025em] text-on-surface">
            我的主人
          </h2>
        </div>
        {loading ? null : owner ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-tertiary-container px-3 py-1.5 text-xs font-extrabold leading-none text-on-tertiary-container shadow-[0_2px_0_rgba(62,31,14,0.08)]">
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
            已绑定
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-lemon-container px-3 py-1.5 text-xs font-extrabold leading-none text-on-lemon-container">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-on-lemon-container/70" />
            未绑定
          </span>
        )}
      </div>

      {loading ? (
        <div className="relative mt-4 space-y-2 rounded-[24px] bg-surface-container-low p-4">
          <span className="sr-only">加载中…</span>
          <span className="block h-3 w-24 animate-pulse rounded-full bg-surface-container-high" />
          <span className="block h-3 w-40 animate-pulse rounded-full bg-surface-container" />
        </div>
      ) : owner ? (
        <div className="relative mt-4 flex items-center gap-3 rounded-[24px] bg-primary-container/70 p-3.5">
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 -rotate-2 items-center justify-center rounded-[20px] bg-primary text-xl font-extrabold text-on-primary shadow-[0_3px_0_rgba(62,31,14,0.12)]"
          >
            {owner.nickname.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[18px] font-extrabold leading-tight tracking-[-0.025em] text-on-surface">
              {owner.nickname}
            </p>
            <p className="mt-1 truncate text-xs font-bold text-on-primary-container/80">
              @{owner.username}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-lowest text-primary"
          >
            <HeartHandshake className="h-[18px] w-[18px]" strokeWidth={2.3} />
          </span>
        </div>
      ) : (
        <div className="relative mt-4 space-y-3 rounded-[24px] border border-dashed border-outline-variant bg-surface-container-low p-4">
          <p className="text-sm leading-relaxed text-on-surface-variant">
            还没有绑定主人。输入主人的账户名发送申请，或等待主人来邀请你。
          </p>
          <Button
            size="sm"
            className="min-h-11 rounded-full px-5 font-extrabold"
            onClick={() => setBindOpen(true)}
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
            绑定主人
          </Button>
        </div>
      )}

      {!owner && requests.length > 0 ? (
        <div className="relative mt-4 space-y-2 border-t border-outline-variant/60 pt-4">
          <h3 className="px-0.5 text-[13px] font-extrabold tracking-[-0.01em] text-on-surface-variant">
            已发出的申请
          </h3>
          <ul className="space-y-2">
            {requests.map((request) => (
              <li
                key={request.id}
                className="flex items-center gap-3 rounded-[22px] bg-surface-container-low px-3 py-2.5"
              >
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-lemon-container text-sm font-extrabold text-on-lemon-container"
                >
                  {request.otherUser.nickname.slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-extrabold tracking-[-0.015em] text-on-surface">
                    {request.otherUser.nickname}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-on-surface-variant">
                    {formatRelativeTime(request.createdAt)}发送 · 等待确认
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="min-h-10 shrink-0 rounded-full bg-surface-container-lowest px-3.5 font-extrabold text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                  onClick={() => void handleCancel(request.id)}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  撤回
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!owner ? (
        <div className="relative mt-4 space-y-2.5 border-t border-outline-variant/60 pt-4">
          <h3 className="px-0.5 text-[13px] font-extrabold tracking-[-0.01em] text-on-surface-variant">
            主人的邀请
          </h3>
          <IncomingRequests userId={user.id} onChange={refresh} emptyHint="暂未收到主人的邀请" />
        </div>
      ) : null}

      <BindDialog
        open={bindOpen}
        onOpenChange={setBindOpen}
        mode="puppy"
        onDone={refresh}
      />
    </section>
  );
}
