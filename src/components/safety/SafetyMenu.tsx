import { useState } from 'react';
import { Flag, MoreHorizontal, UserX } from 'lucide-react';
import { toast } from 'sonner';
import ReportDialog from '@/components/safety/ReportDialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { blockUser } from '@/lib/repo/safety';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import type { ReportTargetType } from '@/lib/types';

interface SafetyMenuProps {
  reportTarget: { type: ReportTargetType; id: string; label: string };
  blockUserId?: string;
  blockNickname?: string;
  onBlocked?: () => void;
  triggerClassName?: string;
  label?: string;
}

export default function SafetyMenu({
  reportTarget,
  blockUserId,
  blockNickname,
  onBlocked,
  triggerClassName,
  label = '更多操作',
}: SafetyMenuProps) {
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const { offline } = useNetworkStatus();

  const confirmBlock = async () => {
    if (!blockUserId || blocking) return;
    if (offline) {
      toast.error('离线时不能拉黑，联网后再试');
      return;
    }
    setBlocking(true);
    const result = await blockUser(blockUserId);
    setBlocking(false);
    setBlockOpen(false);
    if (!result.ok) {
      toast.error(result.message ?? '拉黑失败');
      return;
    }
    toast.success(`已拉黑${blockNickname ? ` ${blockNickname}` : ''}`);
    onBlocked?.();
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={
              triggerClassName ??
              'tap flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
            }
            aria-label={label}
          >
            <MoreHorizontal className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} collisionPadding={12} className="w-48">
          <DropdownMenuItem
            disabled={offline}
            onSelect={() => setReportOpen(true)}
            className="min-h-11 gap-2.5"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lemon-container text-on-lemon-container"
            >
              <Flag className="h-4 w-4" strokeWidth={2.3} />
            </span>
            <span className="font-bold">举报</span>
          </DropdownMenuItem>
          {blockUserId ? (
            <DropdownMenuItem
              variant="destructive"
              disabled={offline}
              onSelect={() => setBlockOpen(true)}
              className="min-h-11 gap-2.5"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-error-container text-on-error-container"
              >
                <UserX className="h-4 w-4" strokeWidth={2.3} />
              </span>
              <span className="font-bold">拉黑</span>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <ReportDialog
        targetType={reportTarget.type}
        targetId={reportTarget.id}
        targetLabel={reportTarget.label}
        open={reportOpen}
        onOpenChange={setReportOpen}
      />

      <AlertDialog open={blockOpen} onOpenChange={setBlockOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <span
              aria-hidden="true"
              className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-[18px] bg-error-container text-on-error-container sm:mx-0"
            >
              <UserX className="h-5 w-5" strokeWidth={2.4} />
            </span>
            <AlertDialogTitle>拉黑{blockNickname ? ` ${blockNickname}` : '这个人'}？</AlertDialogTitle>
            <AlertDialogDescription>
              拉黑后，对方的动态和评论不会出现在你这里，个人页隐藏对方状态，聊天也不能发新消息。绑定关系默认保留，你可以在“我的 → 黑名单”解除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={blocking}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={blocking}
              onClick={(event) => {
                event.preventDefault();
                void confirmBlock();
              }}
            >
              {blocking ? '处理中…' : '确认拉黑'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
