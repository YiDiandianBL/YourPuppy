import { NavLink, useLocation } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { cn } from '@/lib/utils';
import { homePathFor, navForRole } from '@/lib/nav';
import { useNotifications } from '@/contexts/notification-context';
import type { Role } from '@/lib/nav';

interface BottomNavProps {
  role: Role;
}

/**
 * Material 3 Expressive navigation bar: a floating tonal dock, a wide pill indicator
 * for the active destination, and rounded count badges.
 */
export default function BottomNav({ role }: BottomNavProps) {
  const items = navForRole(role);
  const home = homePathFor(role);
  const location = useLocation();
  const { chatUnread, hasNewPost, hasNewStatus } = useNotifications();

  const isItemActive = (path: string) =>
    path === home ? location.pathname === path : location.pathname === path || location.pathname.startsWith(`${path}/`);

  const badgeFor = (path: string) => {
    if (!path.endsWith('/chat') || chatUnread <= 0) return '';
    return chatUnread > 9 ? '9+' : String(chatUnread);
  };

  const dotFor = (path: string) => {
    if (path.endsWith('/feed')) return hasNewPost;
    if (path === '/owner') return hasNewStatus;
    return false;
  };

  return (
    <nav aria-label="主导航" className="app-bottom-nav fixed inset-x-0 bottom-0 z-40 px-3">
      <div className="mx-auto flex w-full max-w-md items-stretch gap-0.5 rounded-[30px] border border-outline-variant/45 bg-surface-container-lowest/95 p-1.5 shadow-[0_14px_36px_-16px_rgba(62,31,14,0.35)] backdrop-blur-xl">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isItemActive(item.path);
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === home}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                if (Capacitor.isNativePlatform()) {
                  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
                }
              }}
              className={cn(
                'tap group relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-[24px] px-0.5 py-1.5 text-[10.5px] transition-colors',
                active ? 'font-extrabold text-on-surface' : 'font-semibold text-on-surface-variant',
              )}
            >
              <span
                className={cn(
                  'relative flex h-8 w-full max-w-[54px] items-center justify-center rounded-full transition-colors duration-300',
                  active
                    ? 'm3-nav-active bg-primary text-on-primary shadow-[0_3px_0_rgba(62,31,14,0.16)]'
                    : 'group-active:bg-surface-container-high',
                )}
              >
                <Icon
                  className={cn('h-[21px] w-[21px] transition-transform duration-300', active && '-rotate-3 scale-105')}
                  strokeWidth={active ? 2.5 : 2.1}
                  aria-hidden="true"
                />
                {dotFor(item.path) ? (
                  <span
                    aria-label="有新内容"
                    className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-primary ring-2 ring-surface-container-lowest"
                  />
                ) : null}
                {badgeFor(item.path) ? (
                  <span
                    aria-label={`${chatUnread} 条未读消息`}
                    className="absolute -right-0.5 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-error px-1 text-[9px] font-extrabold leading-none text-on-error ring-2 ring-surface-container-lowest"
                  >
                    {badgeFor(item.path)}
                  </span>
                ) : null}
              </span>
              <span className={cn('truncate transition-opacity', active ? 'opacity-100' : 'opacity-85')}>
                {item.label}
              </span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
