import { useState } from 'react';
import { Check, CircleAlert, Flag, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { REPORT_REASONS, reportContent } from '@/lib/repo/safety';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import type { ReportReason, ReportTargetType } from '@/lib/types';

interface ReportDialogProps {
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function ReportDialog({
  targetType,
  targetId,
  targetLabel,
  open,
  onOpenChange,
}: ReportDialogProps) {
  const [reason, setReason] = useState<ReportReason>('harassment');
  const [detail, setDetail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { offline } = useNetworkStatus();

  const close = (next: boolean) => {
    if (submitting) return;
    if (!next) {
      setReason('harassment');
      setDetail('');
      setError('');
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (submitting) return;
    if (offline) {
      setError('离线时不能举报，联网后再试');
      return;
    }
    if (reason === 'other' && !detail.trim()) {
      setError('选择“其他”时请简单说明原因');
      return;
    }
    setSubmitting(true);
    setError('');
    const result = await reportContent({ targetType, targetId, reason, detail: detail.trim() });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.message ?? '举报失败，请稍后重试');
      return;
    }
    toast.success('举报已提交，管理员会尽快处理');
    close(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[88dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto">
        <DialogHeader>
          <span
            aria-hidden="true"
            className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-[18px] bg-error-container text-on-error-container sm:mx-0"
          >
            <Flag className="h-5 w-5" strokeWidth={2.4} />
          </span>
          <DialogTitle>举报{targetType === 'post' ? '动态' : '用户'}</DialogTitle>
          <DialogDescription className="break-words">对象：{targetLabel}</DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5">
          <p className="text-sm font-extrabold text-on-surface">举报原因</p>
          {/* M3 选择胶囊：选中为实心主色 + 对勾，未选中为描边 + 浅色底 */}
          <div className="grid grid-cols-2 gap-2">
            {REPORT_REASONS.map((item) => {
              const selected = reason === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => {
                    setReason(item.value);
                    setError('');
                  }}
                  aria-pressed={selected}
                  className={`tap inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border-2 px-2.5 py-2 text-sm font-bold transition-colors ${
                    selected
                      ? 'border-primary bg-primary text-on-primary shadow-[0_2px_0_rgba(62,31,14,0.14)]'
                      : 'border-outline-variant/80 bg-surface-container-low text-on-surface-variant hover:border-primary/45 hover:bg-primary-container/60 hover:text-on-surface'
                  }`}
                >
                  {selected ? (
                    <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} aria-hidden="true" />
                  ) : null}
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="report-detail" className="text-sm font-extrabold text-on-surface">
            补充说明{' '}
            <span className="text-xs font-medium text-on-surface-variant">
              （选填，最多 200 字）
            </span>
          </label>
          <Textarea
            id="report-detail"
            value={detail}
            maxLength={200}
            rows={3}
            onChange={(event) => setDetail(event.target.value)}
            placeholder="简单说明发生了什么，方便管理员判断"
          />
          <p className="pr-1 text-right text-[11px] font-semibold tabular-nums text-on-surface-variant">
            {detail.length}/200
          </p>
        </div>

        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-[18px] bg-error-container px-3.5 py-2.5 text-sm font-semibold leading-relaxed text-on-error-container"
          >
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.3} aria-hidden="true" />
            {error}
          </p>
        ) : null}
        {offline ? (
          <p className="flex items-center gap-2 rounded-[18px] bg-surface-container-high px-3.5 py-2.5 text-sm font-medium text-on-surface-variant">
            <WifiOff className="h-4 w-4 shrink-0" strokeWidth={2.3} aria-hidden="true" />
            离线时只能查看，联网后才能举报。
          </p>
        ) : null}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => close(false)} disabled={submitting}>
            取消
          </Button>
          <Button onClick={() => void submit()} disabled={offline || submitting}>
            {offline ? '离线不可举报' : submitting ? '提交中…' : '提交举报'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
