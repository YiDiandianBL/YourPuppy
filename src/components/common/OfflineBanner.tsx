import { WifiOff } from 'lucide-react';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

/** 离线时全局提示：只读、显示上次缓存内容。 */
export default function OfflineBanner() {
  const { online } = useNetworkStatus();
  if (online) return null;
  return (
    <div className="relative z-10 flex items-center justify-center gap-2 bg-secondary px-3 py-1.5 text-[12px] font-bold text-secondary-foreground">
      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      离线模式 · 只显示已缓存内容，联网后可继续操作
    </div>
  );
}
