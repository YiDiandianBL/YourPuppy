import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, ExternalLink, Info, KeyRound, LockKeyhole, Server, ServerCog } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import ServerConfigForm from '@/components/server/ServerConfigForm';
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
import { useAuth } from '@/contexts/auth-context';
import { writeSession } from '@/contexts/auth-context';
import { setToken } from '@/lib/api';
import { clearLocalCache } from '@/lib/local-cache';
import { clearMediaCache } from '@/lib/media-cache';
import { canChangeServer, getApiBase, getClientKey, setServerConfig } from '@/lib/server-config';
import { SOURCE_URL } from '@/lib/source';

/** 自托管包登录后更换服务器；官方包不会显示这个入口。 */
export default function ServerSettingsPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const currentUrl = getApiBase();
  const currentKey = getClientKey();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ url: string; clientKey: string } | null>(null);

  if (!canChangeServer()) {
    return (
      <div className="m3-app relative min-h-dvh overflow-x-clip">
        <div className="relative z-10 mx-auto w-full max-w-2xl px-4 pb-16 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
          <PageHeader title="服务器设置" description="当前安装包由管理员预置服务器，不能在这里修改。" />
          <section className="relative overflow-hidden rounded-[32px] border border-outline-variant/50 bg-surface-container-low p-5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-secondary-container/70"
            />
            <div className="relative flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] bg-secondary text-secondary-foreground"
              >
                <LockKeyhole className="h-5 w-5" strokeWidth={2.3} />
              </span>
              <div>
                <p className="text-[15px] font-extrabold tracking-[-0.02em] text-on-surface">
                  服务器由管理员预置
                </p>
                <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                  当前安装包不能在这里修改服务器地址，如需更换请联系管理员，或重新安装对应安装包。
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const save = async ({ url, clientKey }: { url: string; clientKey: string }) => {
    if (url === currentUrl && clientKey === currentKey) {
      toast('服务器没有变化');
      return;
    }
    setPending({ url, clientKey });
  };

  const applySwitch = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      // 先本地退出，避免把旧服务器的 token 带到新服务器
      logout();
      setToken(null);
      writeSession(null);
      await Promise.all([clearLocalCache(), clearMediaCache()]);
      setServerConfig(pending.url, pending.clientKey);
      window.location.reload();
    } catch {
      setBusy(false);
      setPending(null);
      toast.error('切换失败，请重试');
    }
  };

  return (
    <div className="m3-app relative min-h-dvh overflow-x-clip">
      <div className="relative z-10 mx-auto w-full max-w-2xl space-y-4 px-4 pb-16 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="tap inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface-container px-3.5 py-2 text-[13px] font-extrabold text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回
        </button>
        <PageHeader title="服务器设置" description="这个 App 不绑定官方服务器，数据只存在你填写的服务器上。" />

        <section className="relative overflow-hidden rounded-[32px] bg-primary p-5 text-on-primary shadow-[0_5px_0_rgba(62,31,14,0.12)]">
          <span
            aria-hidden="true"
            className="m3-sunburst absolute -right-12 -top-12 h-44 w-44 text-primary-container"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-10 -left-8 h-28 w-28 rounded-[44%] bg-brand-orange/35"
          />
          <div className="relative flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-[14px] bg-on-primary/15"
              >
                <Server className="h-[18px] w-[18px]" strokeWidth={2.4} />
              </span>
              <span className="text-xs font-extrabold tracking-[0.02em] text-on-primary/85">当前服务器</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold ${
                currentUrl
                  ? 'bg-tertiary-container text-on-tertiary-container'
                  : 'bg-error-container text-on-error-container'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${currentUrl ? 'bg-tertiary' : 'bg-error'}`}
              />
              {currentUrl ? '已配置' : '尚未设置'}
            </span>
          </div>
          <p className="relative mt-4 break-all text-[20px] font-extrabold leading-snug tracking-[-0.02em]">
            {currentUrl || '尚未设置'}
          </p>
          <div className="relative mt-3 inline-flex items-center gap-1.5 rounded-full bg-on-primary/15 px-3 py-1.5 text-[11px] font-bold text-on-primary/90">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>客户端标识：{currentKey ? '已设置' : '未设置'}</span>
          </div>
        </section>

        <section className="relative overflow-hidden rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-5 shadow-sm sm:p-6">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-secondary-container/60"
          />
          <div className="relative mb-4 flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[16px] bg-secondary-container text-on-secondary-container"
            >
              <ServerCog className="h-5 w-5" strokeWidth={2.3} />
            </span>
            <div>
              <h2 className="text-[19px] font-extrabold leading-tight tracking-[-0.025em] text-on-surface">
                更换服务器
              </h2>
              <p className="mt-0.5 text-xs font-medium leading-relaxed text-on-surface-variant">
                填写新的服务地址后会退出当前账号并回到登录页。
              </p>
            </div>
          </div>
          <div className="relative">
            <ServerConfigForm
              initialUrl={currentUrl}
              initialClientKey={currentKey}
              submitLabel={busy ? '正在切换…' : '保存并切换'}
              busy={busy}
              onSubmit={save}
            />
          </div>
        </section>

        <div className="flex items-start gap-2.5 rounded-[24px] bg-surface-container-low px-4 py-3 text-[12px] font-medium leading-relaxed text-on-surface-variant">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p>切换后会回到登录页。旧服务器的数据不会被删除，只是这台手机不再显示它。</p>
        </div>

        <div className="flex justify-center pt-1">
          <a
            href={SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            className="tap inline-flex min-h-11 items-center gap-1.5 rounded-full bg-secondary-container px-4 py-2 text-[13px] font-extrabold text-on-secondary-container underline-offset-4 transition-colors hover:bg-secondary"
          >
            查看服务器部署文档
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        </div>

        <AlertDialog
          open={Boolean(pending)}
          onOpenChange={(next) => {
            if (!next && !busy) setPending(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <span
                aria-hidden="true"
                className="mb-1 flex h-12 w-12 items-center justify-center self-center rounded-[18px] bg-error-container text-on-error-container sm:self-start"
              >
                <ServerCog className="h-5 w-5" strokeWidth={2.4} />
              </span>
              <AlertDialogTitle>更换服务器？</AlertDialogTitle>
              <AlertDialogDescription>
                更换服务器会退出当前账号，并清空这台手机上已经缓存的聊天和图片。旧服务器的数据不会被删除。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>先不换</AlertDialogCancel>
              <AlertDialogAction
                disabled={busy}
                className="bg-error text-on-error hover:bg-error/90"
                onClick={(event) => {
                  event.preventDefault();
                  void applySwitch();
                }}
              >
                {busy ? '正在切换…' : '退出并切换'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
