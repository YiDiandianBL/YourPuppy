import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import CoinCelebration from '@/components/coins/CoinCelebration';
import NetworkBanner from '@/components/common/NetworkBanner';
import AppHeader from '@/components/nav/AppHeader';
import BottomNav from '@/components/nav/BottomNav';
import { useAuth } from '@/contexts/auth-context';
import type { Role } from '@/lib/nav';

function roleForPath(pathname: string): Role | null {
  if (pathname === '/puppy' || pathname.startsWith('/puppy/')) return 'puppy';
  if (pathname === '/owner' || pathname.startsWith('/owner/')) return 'owner';
  return null;
}

export default function Layout() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const pathRole = roleForPath(pathname);
  const scrollPositions = useRef(new Map<string, number>());
  const previousPath = useRef(pathname);

  // 原生 App 会记住每个 Tab 的位置；二级页返回时也回到进入前的位置。
  useEffect(() => {
    const from = previousPath.current;
    if (from === pathname) return;
    scrollPositions.current.set(from, window.scrollY);
    const target = scrollPositions.current.get(pathname);
    previousPath.current = pathname;
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: target ?? 0, left: 0, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  if (!pathRole) {
    return <Outlet />;
  }

  const role = user?.role ?? pathRole;

  return (
    <div className="m3-app relative flex min-h-dvh flex-col overflow-x-clip">
      <AppHeader role={role} nickname={user?.nickname} avatar={user?.avatar} />
      <main className="m3-main relative z-10 mx-auto w-full min-w-0 max-w-3xl flex-1 px-4 pb-32 pt-3">
        <NetworkBanner />
        <Outlet />
      </main>
      <BottomNav role={role} />
      <CoinCelebration />
    </div>
  );
}
