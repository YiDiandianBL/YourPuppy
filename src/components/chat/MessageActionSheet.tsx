import { useState } from 'react';
import { Copy, Flag, Quote, Trash2, UserX } from 'lucide-react';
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
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { blockUser } from '@/lib/repo/safety';
import type { IMessage } from '@/lib/types';

interface MessageActionSheetProps {
  message: IMessage | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canQuote: boolean;
  canDelete: boolean;
  canBlock: boolean;
  onQuote: (message: IMessage) => void;
  onDelete: (message: IMessage) => void;
  onBlocked?: () => void;
}

const actionClass =
  'tap flex min-h-[52px] w-full items-center gap-3 rounded-[20px] bg-surface-container-lowest px-3 py-2.5 text-left text-[15px] font-bold shadow-[0_1px_2px_rgba(62,31,14,0.04)] disabled:opacity-45';
const normalActionClass = `${actionClass} text-on-surface hover:bg-surface-container-high`;
const dangerActionClass = `${actionClass} text-error hover:bg-error-container/70`;

/** 长按消息后的操作面板：引用、删除、举报、拉黑。 */
export default function MessageActionSheet({
  message,
  open,
  onOpenChange,
  canQuote,
  canDelete,
  canBlock,
  onQuote,
  onDelete,
  onBlocked,
}: MessageActionSheetProps) {
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [target, setTarget] = useState<IMessage | null>(null);
  const { offline } = useNetworkStatus();

  const close = () => onOpenChange(false);

  const copyText = async () => {
    const content = message?.text ?? '';
    if (!content.trim()) return;
    try {
      await navigator.clipboard.writeText(content);
      toast.success('已复制文字');
    } catch {
      const area = document.createElement('textarea');
      area.value = content;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (ok) toast.success('已复制文字');
      else toast.error('复制失败，请手动选择文字');
    }
  };

  const rememberTarget = () => {
    if (message) setTarget(message);
    return message ?? target;
  };

  const confirmBlock = async () => {
    const subject = target;
    if (!subject || blocking) return;
    if (offline) {
      toast.error('离线时不能拉黑，联网后再试');
      return;
    }
    setBlocking(true);
    const result = await blockUser(subject.senderId);
    setBlocking(false);
    setBlockOpen(false);
    if (!result.ok) {
      toast.error(result.message ?? '拉黑失败');
      return;
    }
    toast.success(`已拉黑 ${subject.senderNickname}`);
    onBlocked?.();
  };

  const preview = message
    ? message.text.trim().slice(0, 24) || (message.images.length > 0 ? '[图片]' : '')
    : '';

  return (
    <>
      {open ? (
        <Drawer open={open} onOpenChange={onOpenChange}>
          <DrawerContent className="px-3 pb-[calc(env(safe-area-inset-bottom)+12px)]">
          <DrawerHeader className="px-2 pb-3 pt-0 text-left">
            <span className="mb-1 flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-orange" />
              <span className="h-2.5 w-7 rounded-full bg-secondary" />
              <span className="h-2.5 w-2.5 rounded-full bg-tertiary-container" />
            </span>
            <DrawerTitle className="text-[21px] font-extrabold tracking-[-0.03em] text-on-surface">消息操作</DrawerTitle>
            <DrawerDescription className="mt-0.5 truncate text-xs font-medium text-on-surface-variant">
              {message ? `${message.senderNickname}：${preview}` : ''}
            </DrawerDescription>
          </DrawerHeader>

          <div className="space-y-2">
            {message?.text.trim() ? (
              <button
                type="button"
                className={normalActionClass}
                onClick={() => {
                  void copyText();
                  close();
                }}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-sky-container text-on-sky-container">
                  <Copy className="h-[18px] w-[18px]" strokeWidth={2.3} aria-hidden="true" />
                </span>
                复制文字
              </button>
            ) : null}
            {canQuote ? (
              <button
                type="button"
                className={normalActionClass}
                onClick={() => {
                  if (message) onQuote(message);
                  close();
                }}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-primary-container text-on-primary-container">
                  <Quote className="h-[18px] w-[18px]" strokeWidth={2.3} aria-hidden="true" />
                </span>
                引用这条消息
              </button>
            ) : null}
            {canDelete ? (
              <button
                type="button"
                className={dangerActionClass}
                onClick={() => {
                  if (message) onDelete(message);
                  close();
                }}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-error-container text-on-error-container">
                  <Trash2 className="h-[18px] w-[18px]" strokeWidth={2.3} aria-hidden="true" />
                </span>
                删除这条消息
              </button>
            ) : null}
            <button
              type="button"
              className={normalActionClass}
              disabled={offline}
              onClick={() => {
                rememberTarget();
                close();
                setReportOpen(true);
              }}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-surface-container-high text-on-surface-variant">
                <Flag className="h-[18px] w-[18px]" strokeWidth={2.3} aria-hidden="true" />
              </span>
              举报
            </button>
            {canBlock ? (
              <button
                type="button"
                className={dangerActionClass}
                disabled={offline}
                onClick={() => {
                  rememberTarget();
                  close();
                  setBlockOpen(true);
                }}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-error-container text-on-error-container">
                  <UserX className="h-[18px] w-[18px]" strokeWidth={2.3} aria-hidden="true" />
                </span>
                拉黑
              </button>
            ) : null}
          </div>

          <button
            type="button"
            className="tap mt-2.5 min-h-12 w-full rounded-full bg-surface-container-highest px-3 py-3 text-sm font-extrabold text-on-surface-variant hover:bg-surface-container-high"
            onClick={close}
          >
            取消
          </button>
        </DrawerContent>
        </Drawer>
      ) : null}

      <ReportDialog
        targetType="user"
        targetId={target?.senderId ?? ''}
        targetLabel={target?.senderNickname ?? ''}
        open={reportOpen}
        onOpenChange={setReportOpen}
      />

      <AlertDialog open={blockOpen} onOpenChange={setBlockOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>拉黑 {target?.senderNickname ?? '这个人'}？</AlertDialogTitle>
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
