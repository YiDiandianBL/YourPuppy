import { useState, type FormEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { setStatus } from '@/lib/repo/statuses';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

interface StatusDialogProps {
  puppyId: string;
  current?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}

export default function StatusDialog({
  puppyId,
  current,
  open,
  onOpenChange,
  onDone,
}: StatusDialogProps) {
  const [text, setText] = useState(current ?? '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { offline } = useNetworkStatus();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (offline) {
      setError('离线时不能更新状态，联网后再试');
      return;
    }
    setError('');
    setSubmitting(true);
    const result = await setStatus(puppyId, text);
    setSubmitting(false);

    if (result.ok === false) {
      setError(result.message ?? '保存失败');
      return;
    }
    toast.success('状态已同步给主人');
    onOpenChange(false);
    onDone?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-12 w-12 -rotate-3 items-center justify-center rounded-[18px] bg-secondary-container text-on-secondary-container shadow-[0_3px_0_rgba(62,31,14,0.10)]"
          >
            <Sparkles className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <DialogTitle>我的状态</DialogTitle>
          <DialogDescription>更新后，主人的首页会立刻看到这句话。</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div className="rounded-[26px] bg-surface-container-low p-2.5">
            <Textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="例如：今天乖乖等主人回家"
              maxLength={100}
              rows={3}
              aria-label="状态内容"
            />
          </div>
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-[11px] font-medium text-on-surface-variant">
              写一句今天的心情或小事
            </p>
            <p className="shrink-0 text-right text-xs font-bold tabular-nums text-on-surface-variant">
              {text.length}/100
            </p>
          </div>
          {error ? (
            <p className="rounded-[18px] bg-error-container px-3.5 py-2.5 text-sm font-bold leading-snug text-on-error-container">
              {error}
            </p>
          ) : null}
          {offline ? (
            <p className="rounded-[18px] bg-surface-container-low px-3.5 py-2.5 text-sm font-medium leading-snug text-on-surface-variant">
              离线时只能查看，联网后才能更新状态。
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="submit"
              className="h-12 w-full rounded-full text-[15px] font-extrabold shadow-[0_4px_0_rgba(62,31,14,0.16)] disabled:shadow-none"
              disabled={offline || submitting}
            >
              {offline ? '离线不可更新' : submitting ? '保存中…' : '保存状态'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
