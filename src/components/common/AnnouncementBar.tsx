import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';
import { getAnnouncement, type IAnnouncement } from '@/lib/repo/announcements';

/**
 * App 顶部公告条：有公告才出现，内容横向滚动；没有公告时不占任何高度。
 * 放在 AppHeader 内部，属于正常文档流，不会遮住下面的内容。
 */
export default function AnnouncementBar() {
  const { user } = useAuth();
  const [loaded, setLoaded] = useState<{ userId: string; data: IAnnouncement | null } | null>(null);

  useEffect(() => {
    if (!user) return undefined;
    const userId = user.id;
    let alive = true;
    const load = async () => {
      const next = await getAnnouncement();
      if (alive) setLoaded({ userId, data: next });
    };
    void load();
    const timer = window.setInterval(load, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [user]);

  const announcement = user && loaded?.userId === user.id ? loaded.data : null;
  if (!user || !announcement) return null;

  const text = `${announcement.title}：${announcement.body}`;

  return (
    <div
      data-testid="announcement-bar"
      className="relative mx-3 mb-1 mt-2 flex items-center gap-2 overflow-hidden rounded-full bg-sun px-2 py-1.5 text-on-sun shadow-[0_1px_0_rgba(62,31,14,0.1)]"
      role="status"
      aria-live="polite"
    >
      <span className="flex shrink-0 items-center gap-1 rounded-full bg-on-sun/10 px-2 py-0.5 text-[10px] font-extrabold">
        <Megaphone className="h-3 w-3" aria-hidden="true" />
        公告
      </span>
      <div className="relative min-w-0 flex-1 overflow-hidden">
        <div className="announcement-track text-[12px] leading-5">
          <span className="pr-12">{text}</span>
          <span className="pr-12" aria-hidden="true">{text}</span>
        </div>
      </div>
    </div>
  );
}
