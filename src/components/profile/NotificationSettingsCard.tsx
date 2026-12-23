import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertCircle, BellRing, Check, ChevronRight, ShieldCheck, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isNativePushAvailable, PuppyPush } from '@/lib/native-push';

interface IStatus {
  enabled: boolean;
  ignoringBatteryOptimizations: boolean;
  serviceRunning: boolean;
  brand: string;
  sdk: number;
}

const BRAND_HINTS: { match: RegExp; label: string }[] = [
  { match: /xiaomi|redmi/i, label: '小米 / 红米：自启动 + 省电策略选「无限制」' },
  { match: /huawei|honor/i, label: '华为 / 荣耀：应用启动管理改为「手动管理」，全部允许' },
  { match: /oppo|oneplus|realme/i, label: 'OPPO / 一加：允许自启动，耗电管理设为「允许后台运行」' },
  { match: /vivo|iqoo/i, label: 'vivo / iQOO：允许后台高耗电与自启动' },
  { match: /meizu/i, label: '魅族：允许自启动与后台运行' },
  { match: /samsung/i, label: '三星：电池设置里把 Puppy 设为「不受限制」' },
];

function brandHint(brand: string) {
  return BRAND_HINTS.find((item) => item.match.test(brand))?.label
    ?? '在系统设置里允许 Puppy 自启动与后台运行';
}

function StatusRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[22px] bg-surface-container-low px-3.5 py-3">
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
          ok ? 'bg-mint-container text-on-mint-container' : 'bg-sun text-on-sun'
        }`}
        aria-hidden="true"
      >
        {ok ? (
          <Check className="h-4 w-4" strokeWidth={3} />
        ) : (
          <AlertCircle className="h-4 w-4" strokeWidth={2.6} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-sm font-extrabold tracking-[-0.015em] text-on-surface">{label}</p>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold leading-none ${
              ok
                ? 'bg-mint-container text-on-mint-container'
                : 'bg-lemon-container text-on-lemon-container'
            }`}
          >
            {ok ? '正常' : '需处理'}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">{detail}</p>
      </div>
    </div>
  );
}

/**
 * 通知与后台设置：国产 ROM 没有 FCM，靠前台服务 + SSE 保持连接，
 * 所以把「通知权限 / 电池白名单 / 自启动」做成可一键跳转的品牌化引导。
 */
export default function NotificationSettingsCard() {
  const native = isNativePushAvailable();
  const [status, setStatus] = useState<IStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!native) return;
    try {
      setStatus(await PuppyPush.notificationStatus());
    } catch {
      setStatus(null);
    }
  }, [native]);

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(initial);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  if (!native) return null;

  const enabled = status?.enabled ?? false;
  const whitelisted = status?.ignoringBatteryOptimizations ?? false;
  const running = status?.serviceRunning ?? false;
  const allGood = enabled && whitelisted;
  const pendingSteps = [enabled, whitelisted].filter((item) => !item).length;

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await action();
    } catch {
      toast.error(fallback);
    } finally {
      setBusy(false);
      setTimeout(() => void refresh(), 800);
    }
  };

  return (
    <section
      className="relative overflow-hidden rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-5 shadow-sm"
      aria-label="通知与后台设置"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-9 -top-11 h-32 w-32 rounded-full bg-sky-container/80"
      />
      <span
        aria-hidden="true"
        className="m3-sunburst absolute -right-12 -top-14 h-44 w-44 text-sky-container"
      />
      <div className="relative flex items-start gap-3.5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] bg-sky-container text-on-sky-container">
          <BellRing className="h-5 w-5" strokeWidth={2.3} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-[19px] font-extrabold tracking-[-0.025em] text-on-surface">通知与后台</p>
            <span
              className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold leading-none ${
                allGood
                  ? 'bg-mint-container text-on-mint-container'
                  : 'bg-lemon-container text-on-lemon-container'
              }`}
            >
              {allGood ? '已就绪' : `待设置 ${pendingSteps}`}
            </span>
          </div>
          <p className="mt-1 text-xs font-medium leading-relaxed text-on-surface-variant">
            {allGood ? '设置完成，锁屏也能收到消息' : '国产手机需要手动放行，才能稳定收到消息'}
          </p>
        </div>
      </div>

      <div className="relative mt-4 space-y-2">
        <StatusRow
          ok={enabled}
          label="通知权限"
          detail={enabled ? '系统允许 Puppy 发通知' : '未开启，消息、动态、状态都不会提醒'}
        />
        <StatusRow
          ok={whitelisted}
          label="电池优化白名单"
          detail={whitelisted ? '已允许后台运行' : '未允许，息屏后可能被系统冻结'}
        />
        <StatusRow
          ok={running}
          label="后台连接"
          detail={running ? '常驻连接已启动' : '未启动，请先确认已登录并开启通知'}
        />
      </div>

      {status ? (
        <p className="relative mt-3 flex items-start gap-2 rounded-[20px] bg-lemon-container/60 px-3.5 py-2.5 text-[11px] font-medium leading-relaxed text-on-lemon-container">
          <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {brandHint(status.brand)}
        </p>
      ) : null}

      <div className="relative mt-4 grid gap-2">
        {!enabled ? (
          <Button
            type="button"
            disabled={busy}
            onClick={() => void run(() => PuppyPush.openNotificationSettings(), '打不开通知设置，请手动到系统设置里开启')}
            className="w-full"
          >
            开启通知权限
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
        {!whitelisted ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void run(() => PuppyPush.requestIgnoreBatteryOptimizations(), '打不开电池设置，请手动允许后台运行')}
            className="w-full border-primary/35 bg-surface-container-lowest font-extrabold text-primary"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            允许后台运行
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => void run(() => PuppyPush.openAutoStartSettings(), '打不开自启动设置，请手动到应用信息页设置')}
          className="w-full bg-surface-container-high font-extrabold text-on-surface hover:bg-surface-container-highest"
        >
          设置自启动 / 后台保护
        </Button>
      </div>
    </section>
  );
}
