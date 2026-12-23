import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, ShieldOff, UserX } from 'lucide-react';
import { toast } from 'sonner';
import EmptyState from '@/components/common/EmptyState';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { listBlockedUsers, unblockUser } from '@/lib/repo/safety';
import type { IBlockedUser } from '@/lib/types';

const TILE_TONES = [
  'bg-secondary text-secondary-foreground',
  'bg-primary-container text-on-primary-container',
  'bg-sky-container text-on-sky-container',
  'bg-blush-container text-on-blush-container',
];

export default function BlockedUsersPage() {
  const navigate = useNavigate();
  const [blocks, setBlocks] = useState<IBlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let active = true;
    listBlockedUsers()
      .then((rows) => {
        if (active) setBlocks(rows);
      })
      .catch(() => {
        if (active) toast.error('黑名单加载失败，请检查网络');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const unblock = async (userId: string) => {
    if (busyId) return;
    setBusyId(userId);
    const result = await unblockUser(userId);
    setBusyId('');
    if (!result.ok) {
      toast.error(result.message ?? '解除失败');
      return;
    }
    setBlocks((current) => current.filter((item) => item.userId !== userId));
    toast.success('已解除拉黑');
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="tap mb-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-container-low py-1.5 pl-1.5 pr-4 text-sm font-bold text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container-lowest text-primary shadow-sm"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2.4} />
        </span>
        返回
      </button>
      <PageHeader
        title="黑名单"
        description="被拉黑的人不会出现在你的动态和评论里，也不能和你发新消息。"
      />

      {/* 黑名单概览：丁香紫大色块 + 大号计数 */}
      <section
        aria-label="黑名单概览"
        className="relative mb-4 overflow-hidden rounded-[32px] bg-secondary p-5 text-secondary-foreground shadow-[0_5px_0_rgba(62,31,14,0.1)]"
      >
        <span
          aria-hidden="true"
          className="m3-sunburst absolute -right-12 -top-12 h-44 w-44 text-secondary-foreground"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 -left-10 h-36 w-36 rounded-[46%] bg-white/25"
        />
        <div className="relative flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold text-secondary-foreground/75">已拉黑</p>
            <p className="mt-2 flex items-baseline gap-1.5 text-[44px] font-extrabold leading-none tracking-[-0.055em] tabular-nums">
              {loading ? '—' : blocks.length}
              <span className="text-sm font-bold tracking-normal text-secondary-foreground/70">人</span>
            </p>
          </div>
          <span className="flex h-12 w-12 items-center justify-center rounded-[18px] bg-secondary-foreground/10">
            <ShieldOff className="h-6 w-6" strokeWidth={2.3} aria-hidden="true" />
          </span>
        </div>
      </section>

      {loading ? (
        <div className="m3-card flex flex-col items-center gap-3 px-5 py-10" aria-busy="true">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold text-on-surface-variant">加载中…</p>
        </div>
      ) : blocks.length === 0 ? (
        <EmptyState
          icon={<ShieldOff className="h-6 w-6" aria-hidden="true" />}
          title="还没有拉黑任何人"
          description="在动态、聊天或个人页可以选择拉黑。"
        />
      ) : (
        <ul className="space-y-3">
          {blocks.map((item, index) => (
            <li key={item.userId} className="m3-card relative overflow-hidden p-3.5">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -right-7 -top-9 h-24 w-24 rounded-full ${
                  index % 2 === 0 ? 'bg-primary-container/55' : 'bg-secondary-container/60'
                }`}
              />
              <div className="relative flex items-center gap-3">
                {item.avatar ? (
                  <img
                    src={item.avatar}
                    alt=""
                    className="h-[52px] w-[52px] shrink-0 rounded-[18px] object-cover shadow-sm ring-2 ring-surface-container-lowest"
                  />
                ) : (
                  <span
                    className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[18px] text-xl font-extrabold ${
                      TILE_TONES[index % TILE_TONES.length]
                    }`}
                  >
                    {item.nickname.slice(0, 1)}
                  </span>
                )}
                <Link to={`/users/${item.userId}`} className="block min-w-0 flex-1 py-0.5">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[16px] font-extrabold tracking-[-0.02em] text-on-surface">
                      {item.nickname}
                    </span>
                    <span className="shrink-0 rounded-full bg-primary-container px-2 py-0.5 text-[10px] font-extrabold text-on-primary-container">
                      {item.role === 'owner' ? '主人' : '小狗'}
                    </span>
                  </span>
                  <span className="mt-1 flex items-center gap-1.5 text-[12px] font-medium text-on-surface-variant">
                    <span className="truncate">@{item.username}</span>
                    <span aria-hidden="true" className="text-outline">
                      ·
                    </span>
                    <span className="shrink-0 rounded-full bg-blush-container px-2 py-0.5 text-[10px] font-extrabold text-on-blush-container">
                      已拉黑
                    </span>
                  </span>
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0 border-outline-variant bg-surface-container-lowest px-4 text-on-surface hover:bg-surface-container-high"
                  disabled={busyId === item.userId}
                  onClick={() => void unblock(item.userId)}
                >
                  <UserX className="h-4 w-4" aria-hidden="true" />
                  {busyId === item.userId ? '处理中…' : '解除'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
