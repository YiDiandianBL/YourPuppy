import { useEffect, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import UpdateDialog from '@/components/common/UpdateDialog';
import { checkAppUpdate, getCurrentVersion, type IUpdateInfo } from '@/lib/update';
import { isNativePushAvailable } from '@/lib/native-push';

/** 「我的」页里的版本信息与手动检查更新入口。 */
export default function AppUpdateCard() {
  const [version, setVersion] = useState<{ versionCode: number; versionName: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [info, setInfo] = useState<IUpdateInfo | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void getCurrentVersion().then((next) => {
      if (alive) setVersion(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  const check = async () => {
    if (checking) return;
    if (!isNativePushAvailable()) {
      toast.info('检查更新只在安卓 App 内可用');
      return;
    }
    setChecking(true);
    try {
      const next = await checkAppUpdate();
      if (next) {
        setInfo(next);
        setOpen(true);
      } else {
        toast.success('已经是最新版本啦');
      }
    } catch {
      toast.error('检查更新失败，请检查网络后重试');
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className="relative overflow-hidden rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-5 shadow-sm">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-lemon-container/75"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-10 -left-8 h-20 w-20 rounded-[42%] bg-primary-container/50"
      />
      <div className="relative flex items-center gap-3.5">
        <span className="flex h-12 w-12 shrink-0 -rotate-3 items-center justify-center rounded-[18px] bg-sun text-on-sun shadow-[0_3px_0_rgba(62,31,14,0.12)]">
          <Sparkles className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-extrabold tracking-[-0.02em] text-on-surface">应用更新</p>
          <p className="mt-1 text-xs font-medium leading-relaxed text-on-surface-variant">
            {version ? `当前版本 v${version.versionName}（${version.versionCode}）` : '网页版无需更新'}
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="min-h-11 shrink-0 rounded-full bg-surface-container-high px-4 font-extrabold text-on-surface hover:bg-surface-container-highest"
          onClick={() => void check()}
          disabled={checking}
        >
          <RefreshCw
            className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {checking ? '检查中…' : '检查更新'}
        </Button>
      </div>
      <UpdateDialog info={info} open={open} onClose={() => setOpen(false)} />
    </section>
  );
}
