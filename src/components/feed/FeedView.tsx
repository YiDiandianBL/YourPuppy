import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { PencilLine, Sparkles } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import EmptyState from '@/components/common/EmptyState';
import ImagePicker from '@/components/common/ImagePicker';
import PostCard from '@/components/feed/PostCard';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useFeed } from '@/hooks/useData';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useNotifications } from '@/contexts/notification-context';
import { createPost } from '@/lib/repo/posts';
import type { IUser } from '@/lib/types';

interface FeedViewProps {
  currentUser: IUser;
  title: string;
  description: string;
}

export default function FeedView({ currentUser, title, description }: FeedViewProps) {
  const { posts, loading, reload } = useFeed(currentUser.id);
  const { offline } = useNetworkStatus();
  const { markFeedSeen } = useNotifications();
  const [text, setText] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);

  // 正在看动态，就把「有新动态」标记清掉
  useEffect(() => {
    if (!loading && posts.length > 0) markFeedSeen();
  }, [loading, posts.length, markFeedSeen]);

  const handlePublish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (offline || publishing) return;
    setError('');
    setPublishing(true);
    const result = await createPost(currentUser.id, text, images);
    setPublishing(false);

    if (result.ok === false) {
      setError(result.message ?? '发布失败');
      return;
    }
    setText('');
    setImages([]);
    toast.success('动态已发布');
    reload();
  };

  return (
    <div className="space-y-5">
      <PageHeader title={title} description={description} />

      <form
        onSubmit={handlePublish}
        className="relative overflow-hidden rounded-[32px] bg-secondary-container p-4 text-on-secondary-container shadow-[0_3px_0_rgba(62,31,14,0.08)]"
      >
        <span
          aria-hidden="true"
          className="m3-sunburst pointer-events-none absolute -right-12 -top-14 h-40 w-40 text-secondary-foreground"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -left-10 h-32 w-32 rounded-full bg-surface-container-lowest/45"
        />

        <div className="relative mb-3 flex items-center gap-2.5">
          {currentUser.avatar ? (
            <img
              src={currentUser.avatar}
              alt=""
              className="h-10 w-10 shrink-0 rounded-[14px] object-cover shadow-sm ring-2 ring-surface-container-lowest"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-surface-container-lowest text-[15px] font-extrabold text-secondary-foreground shadow-sm ring-2 ring-surface-container-lowest">
              {currentUser.nickname.slice(0, 1)}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-extrabold leading-tight tracking-[-0.02em] text-on-secondary-container">
              分享今天的小确幸
            </p>
            <p className="mt-0.5 truncate text-[11px] font-medium text-on-secondary-container/70">
              主人和小狗都能看到
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 -rotate-6 items-center justify-center rounded-[14px] bg-sun text-on-sun shadow-[0_2px_0_rgba(62,31,14,0.12)]">
            <Sparkles className="h-5 w-5" strokeWidth={2.3} aria-hidden="true" />
          </span>
        </div>

        <div className="relative space-y-2.5">
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={offline ? '离线状态只能查看，联网后才能发布' : '今天想记录点什么？'}
            maxLength={500}
            rows={3}
            aria-label="动态内容"
            disabled={offline || publishing}
          />
          <div className="flex items-center justify-between gap-2 px-1 text-xs">
            <span className="inline-flex items-center rounded-full bg-surface-container-lowest/75 px-2.5 py-1 text-[11px] font-extrabold tabular-nums text-on-secondary-container/80">
              {text.length}/500
            </span>
          </div>
          <ImagePicker images={images} onChange={setImages} disabled={offline || publishing} />
          {offline ? (
            <p className="px-1 text-[11px] font-semibold text-on-secondary-container/80">
              离线时只能浏览已缓存的动态和评论。
            </p>
          ) : null}
          {error ? (
            <p className="rounded-[16px] bg-error-container px-3 py-2 text-xs font-bold text-on-error-container">
              {error}
            </p>
          ) : null}
          <Button
            type="submit"
            className="h-12 w-full rounded-full text-[15px] font-extrabold shadow-[0_3px_0_rgba(62,31,14,0.16)]"
            disabled={offline || publishing || (!text.trim() && images.length === 0)}
          >
            <PencilLine className="h-4 w-4" aria-hidden="true" />
            {offline ? '离线不可发布' : publishing ? '发布中…' : '发布动态'}
          </Button>
        </div>
      </form>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          <h2 className="text-[20px] font-extrabold tracking-[-0.025em] text-on-surface">团体动态</h2>
          {!loading && posts.length > 0 ? (
            <span className="rounded-full bg-primary-container px-2.5 py-1 text-[11px] font-extrabold text-on-primary-container">
              {posts.length} 条
            </span>
          ) : null}
        </div>

        {loading ? (
          <p className="px-1 py-4 text-sm font-medium text-on-surface-variant">加载中…</p>
        ) : posts.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="h-5 w-5" aria-hidden="true" />}
            title="还没有动态"
            description="发一条日常，主人和小狗都能看到、点赞和评论。"
          />
        ) : (
          <div className="space-y-3">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} currentUser={currentUser} onChanged={reload} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
