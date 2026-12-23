import { toast } from 'sonner';
import { Check, Inbox, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useIncomingRequests } from '@/hooks/useData';
import { respondToRequest } from '@/lib/repo/pairs';
import { formatRelativeTime } from '@/lib/time';

interface IncomingRequestsProps {
  userId: string;
  onChange?: () => void;
  emptyHint?: string;
}

export default function IncomingRequests({ userId, onChange, emptyHint }: IncomingRequestsProps) {
  const { requests, reload } = useIncomingRequests(userId);

  const handleRespond = async (requestId: string, accept: boolean) => {
    const result = await respondToRequest(requestId, userId, accept);
    if (result.ok === false) {
      toast.error(result.message);
      return;
    }
    toast.success(accept ? '已同意绑定' : '已拒绝申请');
    reload();
    onChange?.();
  };

  if (requests.length === 0) {
    return (
      <div className="flex items-center gap-2.5 rounded-[24px] border border-dashed border-outline-variant bg-surface-container-low px-4 py-4">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"
        >
          <Inbox className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <p className="min-w-0 text-sm font-semibold text-on-surface-variant">
          {emptyHint ?? '暂无待处理的绑定申请'}
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {requests.map((request) => {
        const fromOwner = request.otherUser.role === 'owner';
        const tone = fromOwner
          ? {
              card: 'bg-primary-container text-on-primary-container',
              blob: 'bg-surface-container-lowest/40',
              tile: 'bg-primary text-on-primary shadow-[0_3px_0_rgba(62,31,14,0.14)]',
              roleChip: 'bg-primary text-on-primary',
              sub: 'text-on-primary-container/80',
              reject:
                'border-transparent bg-surface-container-lowest/85 text-on-primary-container hover:bg-surface-container-lowest hover:text-on-primary-container active:bg-surface-container-low',
            }
          : {
              card: 'bg-secondary-container text-on-secondary-container',
              blob: 'bg-surface-container-lowest/45',
              tile: 'bg-surface-container-lowest text-secondary-foreground shadow-[0_3px_0_rgba(62,31,14,0.08)]',
              roleChip: 'bg-surface-container-lowest/85 text-on-secondary-container',
              sub: 'text-on-secondary-container/80',
              reject:
                'border-transparent bg-surface-container-lowest/85 text-on-secondary-container hover:bg-surface-container-lowest hover:text-on-secondary-container active:bg-surface-container-low',
            };

        return (
          <li
            key={request.id}
            className={`relative overflow-hidden rounded-[28px] p-4 shadow-sm ${tone.card}`}
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full ${tone.blob}`}
            />
            <div className="relative flex items-center gap-3">
              <span
                className={`flex h-12 w-12 shrink-0 -rotate-3 items-center justify-center rounded-[18px] text-lg font-extrabold ${tone.tile}`}
              >
                {request.otherUser.nickname.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="truncate text-[17px] font-extrabold leading-tight tracking-[-0.025em]">
                    {request.otherUser.nickname}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-extrabold leading-none ${tone.roleChip}`}
                  >
                    {request.otherUser.role === 'owner' ? '主人' : '小狗'}
                  </span>
                </div>
                <p className={`mt-1 truncate text-xs font-bold ${tone.sub}`}>
                  {request.otherUser.username} · {formatRelativeTime(request.createdAt)}申请
                </p>
              </div>
            </div>
            <div className="relative mt-3.5 grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="outline"
                className={`min-h-11 rounded-full font-extrabold ${tone.reject}`}
                onClick={() => void handleRespond(request.id, false)}
              >
                <X className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
                拒绝
              </Button>
              <Button
                size="sm"
                className="min-h-11 rounded-full font-extrabold"
                onClick={() => void handleRespond(request.id, true)}
              >
                <Check className="h-4 w-4" strokeWidth={2.8} aria-hidden="true" />
                同意
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
