import { Link } from 'react-router-dom';
import { PawPrint, Search } from 'lucide-react';
import AnnouncementBar from '@/components/common/AnnouncementBar';
import OfflineBanner from '@/components/common/OfflineBanner';
import { homePathFor, type Role } from '@/lib/nav';

interface AppHeaderProps {
  role: Role;
  nickname?: string;
  avatar?: string;
}

/**
 * Material 3 Expressive top app bar.
 * The paw mark is a filled tonal shape instead of the former liquid-glass bubble.
 */
export default function AppHeader({ role, nickname, avatar }: AppHeaderProps) {
  return (
    <header className="safe-top sticky top-0 z-30 border-b border-outline-variant/35 bg-surface/85 backdrop-blur-xl">
      <OfflineBanner />
      <AnnouncementBar />
      <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4">
        <Link
          to={homePathFor(role)}
          aria-label="Puppy 首页"
          className="tap -m-1 flex items-center gap-2.5 rounded-2xl p-1"
        >
          <span className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-[16px] bg-primary text-on-primary shadow-[0_3px_0_rgba(62,31,14,0.16)]">
            <span className="m3-sunburst absolute inset-0 text-primary-container" aria-hidden="true" />
            <PawPrint className="relative h-[22px] w-[22px]" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[22px] font-extrabold tracking-[-0.05em] text-on-surface">Puppy</span>
            <span className="mt-1 text-[10px] font-bold tracking-[0.08em] text-on-surface-variant/85">
              {role === 'owner' ? '主人模式' : '小狗模式'}
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-1.5">
          <Link
            to="/search"
            aria-label="搜索"
            className="tap flex h-11 w-11 items-center justify-center rounded-full bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          >
            <Search className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
          </Link>
          <span
            className={`inline-flex h-7 items-center rounded-full px-3 text-[11px] font-extrabold tracking-[0.02em] ${
              role === 'owner'
                ? 'bg-brand-orange text-on-brand-orange'
                : 'bg-secondary text-secondary-foreground'
            }`}
          >
            {role === 'owner' ? '主人' : '小狗'}
          </span>
          {nickname ? (
            <span className="flex max-w-36 items-center gap-1.5 rounded-full bg-surface-container-high py-1 pl-1 pr-2.5 text-xs font-bold text-on-surface">
              {avatar ? (
                <img src={avatar} alt="" className="h-7 w-7 rounded-full object-cover" />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-[11px] font-extrabold text-secondary-foreground">
                  {nickname.slice(0, 1)}
                </span>
              )}
              <span className="truncate">{nickname}</span>
            </span>
          ) : null}
        </div>
      </div>
    </header>
  );
}
