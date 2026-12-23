import { useEffect, useState } from 'react';
import { CircleAlert, Download, Info, Loader2, PawPrint, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { installAppUpdate, onUpdateProgress, type IUpdateInfo } from '@/lib/update';

interface UpdateDialogProps {
  info: IUpdateInfo | null;
  open: boolean;
  onClose: () => void;
  /** 低于服务器最低版本时必须更新，不能关闭 */
  required?: boolean;
}

/** 新版提示 + 下载进度，启动自动检查和手动检查共用。 */
export default function UpdateDialog({ info, open, onClose, required = false }: UpdateDialogProps) {
  const [percent, setPercent] = useState(0);
  const [status, setStatus] = useState<'idle' | 'downloading' | 'installing'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    if (status !== 'downloading') return undefined;
    let cancelled = false;
    let dispose: (() => Promise<void>) | undefined;
    void onUpdateProgress((state) => {
      if (state.message) {
        setError(state.message);
        setStatus('idle');
        return;
      }
      if (typeof state.percent === 'number') setPercent(state.percent);
      if (state.done) setStatus('installing');
    }).then((cleanup) => {
      if (cancelled) void cleanup();
      else dispose = cleanup;
    });
    return () => {
      cancelled = true;
      void dispose?.();
    };
  }, [status]);

  if (!info) return null;

  const start = async () => {
    setError('');
    setPercent(0);
    setStatus('downloading');
    try {
      await installAppUpdate(info.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法开始更新');
      setStatus('idle');
    }
  };

  const size = info.size ? `${(info.size / 1024 / 1024).toFixed(1)} MB` : '';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          if (required && status === 'idle') return;
          if (status !== 'idle') return;
          setPercent(0);
          setStatus('idle');
          setError('');
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader className="gap-3">
          <span
            aria-hidden="true"
            className="relative flex h-14 w-14 rotate-[-4deg] items-center justify-center overflow-hidden rounded-[20px] bg-primary text-on-primary shadow-[0_4px_0_rgba(62,31,14,0.16)]"
          >
            <span className="m3-sunburst absolute inset-0 text-primary-container" />
            <PawPrint className="relative h-7 w-7" strokeWidth={2.4} />
          </span>
          <DialogTitle className="flex flex-wrap items-center gap-x-2 gap-y-1">
            发现新版本 v{info.versionName}
            <Sparkles className="h-[18px] w-[18px] shrink-0 text-brand-orange" aria-hidden="true" />
          </DialogTitle>
          <DialogDescription>
            {size ? `安装包 ${size}，` : ''}下载完成后会直接打开安装界面。
            {required ? ' 如果系统提示签名不一致，请先卸载旧版再安装；聊天记录保存在服务器，不会丢失。' : ' 账户数据不受影响。'}
          </DialogDescription>
        </DialogHeader>

        {info.notes ? (
          <div className="rounded-[22px] bg-secondary-container px-4 py-3.5 text-on-secondary-container">
            <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-on-secondary-container/70">
              更新内容
            </p>
            <p className="text-sm font-medium leading-relaxed">{info.notes}</p>
          </div>
        ) : null}

        {status === 'downloading' ? (
          <div className="rounded-[22px] bg-surface-container-low p-4">
            <div className="flex items-end justify-between gap-3">
              <p className="text-xs font-bold leading-relaxed text-on-surface-variant">
                正在下载 {percent}%…
              </p>
              <span className="text-[22px] font-extrabold leading-none tracking-[-0.04em] tabular-nums text-primary">
                {percent}%
              </span>
            </div>
            <Progress value={percent} className="mt-3" />
          </div>
        ) : null}
        {status === 'installing' ? (
          <div className="flex items-center gap-2.5 rounded-[22px] bg-tertiary-container px-4 py-3 text-[13px] font-extrabold text-on-tertiary-container">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            <p>下载完成，正在打开安装界面…</p>
          </div>
        ) : null}
        {error ? (
          <div className="flex items-start gap-2.5 rounded-[20px] bg-error-container px-4 py-3 text-on-error-container">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="text-[13px] font-bold leading-relaxed">{error}</p>
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:gap-2">
          {required ? (
            <p className="mr-auto flex items-start gap-1.5 text-left text-xs font-semibold leading-snug text-on-surface-variant">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              当前版本已停止服务，请更新后继续使用
            </p>
          ) : (
            <Button variant="ghost" disabled={status !== 'idle'} onClick={onClose}>
              以后再说
            </Button>
          )}
          <Button className="font-extrabold" onClick={() => void start()} disabled={status !== 'idle'}>
            <Download className="h-[18px] w-[18px]" aria-hidden="true" />
            {status === 'idle' ? '立即更新' : '更新中…'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
