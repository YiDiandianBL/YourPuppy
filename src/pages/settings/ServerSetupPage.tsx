import { useState } from 'react';
import { ExternalLink, PawPrint } from 'lucide-react';
import ServerConfigForm from '@/components/server/ServerConfigForm';
import { setServerConfig } from '@/lib/server-config';
import { SOURCE_URL } from '@/lib/source';

/** 空白包首次启动：必须填写自己的服务器才能进入 App。 */
export default function ServerSetupPage() {
  const [busy, setBusy] = useState(false);

  const save = ({ url, clientKey }: { url: string; clientKey: string }) => {
    setBusy(true);
    setServerConfig(url, clientKey);
    // 让所有模块用新地址重新初始化，回到干净的首屏
    window.location.replace('/');
  };

  return (
    <div className="m3-app relative flex min-h-dvh flex-col overflow-x-clip">
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-10 pt-[calc(env(safe-area-inset-top,0px)+2rem)]">
        <div className="page-enter">
          <div className="mb-6 flex flex-col items-center text-center">
            <span className="relative mb-4 flex h-20 w-20 rotate-[-4deg] items-center justify-center overflow-hidden rounded-[28px] bg-primary text-on-primary shadow-[0_6px_0_rgba(62,31,14,0.16)]">
              <span className="m3-sunburst absolute inset-0 text-primary-container" aria-hidden="true" />
              <PawPrint className="relative h-9 w-9" strokeWidth={2.4} aria-hidden="true" />
              <span
                aria-hidden="true"
                className="absolute -bottom-3 -right-3 h-9 w-9 rounded-full bg-sun"
              />
            </span>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.24em] text-primary">YourPuppy</p>
            <h1 className="mt-2 text-[36px] font-extrabold leading-[1.06] tracking-[-0.05em] text-on-surface">
              连接你的服务器
            </h1>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              <span className="rounded-full bg-secondary px-3 py-1 text-[11px] font-extrabold text-secondary-foreground">
                自托管
              </span>
              <span className="rounded-full bg-tertiary-container px-3 py-1 text-[11px] font-extrabold text-on-tertiary-container">
                数据自有
              </span>
              <span className="rounded-full bg-sky-container px-3 py-1 text-[11px] font-extrabold text-on-sky-container">
                只属于你们
              </span>
            </div>
          </div>

          <p className="mb-5 text-center text-sm font-medium leading-relaxed text-on-surface-variant">
            这个安装包不预置任何服务器。请填写你自己部署的 Puppy 服务地址，账号和数据只会存在那台服务器上。
          </p>

          <section className="relative overflow-hidden rounded-[36px] border border-outline-variant/45 bg-surface-container-lowest p-5 shadow-[0_24px_60px_-32px_rgba(62,31,14,0.38)] sm:p-7">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-14 h-32 w-32 rounded-full bg-secondary-container"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-12 -left-10 h-24 w-24 rounded-[42%] bg-tertiary-container/80"
            />
            <div className="relative">
              <ServerConfigForm submitLabel={busy ? '正在进入…' : '连接并进入'} busy={busy} onSubmit={save} />
            </div>
          </section>

          <div className="mt-5 flex justify-center">
            <a
              href={SOURCE_URL}
              target="_blank"
              rel="noreferrer"
              className="tap inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-surface-container-low px-4 py-2 text-center text-xs font-bold text-on-surface-variant underline-offset-4 transition-colors hover:bg-surface-container-high hover:text-on-surface"
            >
              还没有服务器？查看自托管部署文档
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
