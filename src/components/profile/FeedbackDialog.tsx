import { useState } from 'react';
import { toast } from 'sonner';
import { MessageSquareHeart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { submitFeedback } from '@/lib/repo/feedback';

interface FeedbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function FeedbackDialog({ open, onOpenChange }: FeedbackDialogProps) {
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);

  const trimmed = content.trim();
  const canSubmit = trimmed.length >= 5 && trimmed.length <= 500 && !sending;

  const send = async () => {
    if (!canSubmit) return;
    setSending(true);
    const result = await submitFeedback(trimmed);
    setSending(false);
    if (result.ok === false) {
      toast.error(result.message || '提交失败，请稍后再试');
      return;
    }
    toast.success('反馈已收到，谢谢你！');
    setContent('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!sending ? onOpenChange(next) : undefined)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-lemon-container text-on-lemon-container"
            >
              <MessageSquareHeart className="h-5 w-5" strokeWidth={2.3} />
            </span>
            意见反馈
          </DialogTitle>
          <DialogDescription>
            用起来哪里不顺手、想要什么功能，都可以告诉我们，会直接发到管理后台。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="feedback-content" className="sr-only">
            反馈内容
          </Label>
          <Textarea
            id="feedback-content"
            value={content}
            maxLength={500}
            rows={5}
            autoFocus
            onChange={(event) => setContent(event.target.value)}
            placeholder="至少写 5 个字，例如：希望首页能更快刷新"
            className="min-h-[140px] resize-none"
          />
          <p className="text-right text-xs font-bold tabular-nums text-on-surface-variant">
            {trimmed.length}/500
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={sending}>
            取消
          </Button>
          <Button onClick={() => void send()} disabled={!canSubmit}>
            {sending ? '发送中…' : '提交反馈'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
