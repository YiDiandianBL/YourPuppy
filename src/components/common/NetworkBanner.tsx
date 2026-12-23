import { useState } from 'react';
import { CloudOff, Loader2, RefreshCw, Wifi } from 'lucide-react';
import { toast } from 'sonner';
import { probeServer } from '@/lib/api';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

// EXPORTS: NetworkBanner
// 全局失败态：不遮住内容，先让用户知道看到的是缓存，并给一个真正可点的重试。

export default function NetworkBanner() {
  const { offline, type } = useNetworkStatus();
  const [retrying, setRetrying] = useState(false);
  const [justRecovered, setJustRecovered] = useState(false);

  if (!offline) {
    if (!justRecovered) return null;
    return (
      <div className="mx-auto mb-2 flex w-full max-w-3xl items-center justify-center gap-1.5 rounded-[20px] bg-mint-container px-3 py-2 text-xs font-bold text-on-mint-container">
        <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
        网络回来啦，正在更新内容
      </div>
    );
  }

  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    const ok = await probeServer();
    setRetrying(false);
    if (ok) {
      setJustRecovered(true);
      window.setTimeout(() => setJustRecovered(false), 2400);
      toast.success('连上了，正在刷新');
    } else {
      toast.error('还是连不上，请检查网络或服务器地址');
    }
  };

  return (
    <div className="mx-auto mb-2 flex w-full max-w-3xl items-center gap-2 rounded-[22px] bg-lemon-container px-3.5 py-2.5 text-xs text-on-lemon-container shadow-xs">
      <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 leading-snug">
        <span className="font-semibold">网络走丢了</span>
        <span className="opacity-80">
          {type === 'none' ? ' · 正在显示上次缓存' : ' · 服务器暂时连不上，先看缓存'}
        </span>
      </p>
      <button
        type="button"
        onClick={() => void retry()}
        disabled={retrying}
        className="tap inline-flex shrink-0 items-center gap-1 rounded-full bg-on-lemon-container px-3 py-1.5 font-bold text-lemon-container disabled:opacity-60"
      >
        {retrying ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3 w-3" aria-hidden="true" />}
        {retrying ? '连接中' : '重试'}
      </button>
    </div>
  );
}
