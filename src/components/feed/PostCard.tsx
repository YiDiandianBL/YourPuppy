import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Heart, MessageSquare, Send, Trash2 } from 'lucide-react';
import ImageViewer from '@/components/common/ImageViewer';
import MediaImage from '@/components/common/MediaImage';
import SafetyMenu from '@/components/safety/SafetyMenu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePostComments } from '@/hooks/useData';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import {
  addComment,
  deleteComment,
  deletePost,
  toggleLike,
} from '@/lib/repo/posts';
import { canModerate } from '@/lib/rules';
import { formatRelativeTime } from '@/lib/time';
import type { IPost, IUser } from '@/lib/types';

interface PostCardProps {
  post: IPost;
  currentUser: IUser;
  onChanged: () => void;
}

const AVATAR_TONES = [
  'bg-secondary text-secondary-foreground',
  'bg-tertiary-container text-on-tertiary-container',
  'bg-sky-container text-on-sky-container',
  'bg-blush-container text-on-blush-container',
  'bg-lemon-container text-on-lemon-container',
];

function avatarTone(seed: string) {
  let sum = 0;
  for (let index = 0; index < seed.length; index += 1) {
    sum = (sum + seed.charCodeAt(index)) % 997;
  }
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

export default function PostCard({ post, currentUser, onChanged }: PostCardProps) {
  const { comments, loading, reload } = usePostComments(post.id);
  const { offline } = useNetworkStatus();
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState('');
  const [confirmingPost, setConfirmingPost] = useState(false);
  const [confirmingComment, setConfirmingComment] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);

  const likedByMe = post.likedBy.includes(currentUser.id);
  const canDeletePost = canModerate(
    { id: currentUser.id, role: currentUser.role },
    post.authorId,
    post.ownerId,
  );

  const handleLike = async () => {
    if (offline) {
      toast.error('离线时只能浏览，联网后再点赞');
      return;
    }
    const result = await toggleLike(post.id, currentUser.id);
    if (result.ok === false) {
      toast.error(result.message ?? '操作失败');
      return;
    }
    onChanged();
  };

  const handleComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (offline) {
      setCommentError('离线时不能评论，联网后再试');
      return;
    }
    setCommentError('');
    const result = await addComment(post.id, currentUser.id, commentText);
    if (result.ok === false) {
      setCommentError(result.message ?? '评论失败');
      return;
    }
    setCommentText('');
    reload();
    onChanged();
  };

  const handleDeletePost = async () => {
    if (!confirmingPost) {
      setConfirmingPost(true);
      return;
    }
    const result = await deletePost(post.id, currentUser.id);
    if (result.ok === false) {
      toast.error(result.message ?? '删除失败');
      return;
    }
    toast.success('动态已删除');
    onChanged();
  };

  const handleDeleteComment = async (commentId: string) => {
    if (confirmingComment !== commentId) {
      setConfirmingComment(commentId);
      return;
    }
    const result = await deleteComment(commentId, currentUser.id);
    setConfirmingComment(null);
    if (result.ok === false) {
      toast.error(result.message ?? '删除失败');
      return;
    }
    reload();
    onChanged();
  };

  const visibleComments = comments.filter((comment) => !comment.deleted);

  return (
    <article className="relative overflow-hidden rounded-[28px] border border-outline-variant/45 bg-surface-container-lowest p-4 text-on-surface shadow-[0_1px_2px_rgba(62,31,14,0.04)]">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-primary-container/50"
      />

      <header className="relative flex items-center justify-between gap-2">
        <Link to={`/users/${post.authorId}`} className="flex min-w-0 items-center gap-2.5">
          {post.authorAvatar ? (
            <img
              src={post.authorAvatar}
              alt=""
              className="h-11 w-11 shrink-0 rounded-[16px] object-cover shadow-sm ring-2 ring-surface-container-low"
            />
          ) : (
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] text-[17px] font-extrabold shadow-sm ${avatarTone(
                post.authorId || post.authorNickname,
              )}`}
            >
              {post.authorNickname.slice(0, 1)}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-[15px] font-extrabold leading-tight tracking-[-0.02em] text-on-surface">
              {post.authorNickname}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-on-surface-variant">
              {formatRelativeTime(post.createdAt)}
            </p>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-0.5">
          {canDeletePost ? (
            <Button
              size="sm"
              variant="ghost"
              className={`h-10 min-h-10 rounded-full px-3 text-xs font-bold ${
                confirmingPost
                  ? 'bg-error-container text-on-error-container hover:bg-error-container/80'
                  : 'text-on-surface-variant hover:bg-error-container hover:text-on-error-container'
              }`}
              disabled={offline}
              onClick={handleDeletePost}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {confirmingPost ? '确认删除' : '删除'}
            </Button>
          ) : null}
          {post.authorId !== currentUser.id ? (
            <SafetyMenu
              reportTarget={{
                type: 'post',
                id: post.id,
                label: post.text.trim().slice(0, 30) || '图片动态',
              }}
              blockUserId={post.authorId}
              blockNickname={post.authorNickname}
              onBlocked={onChanged}
              triggerClassName="tap flex h-10 w-10 items-center justify-center rounded-full bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            />
          ) : null}
        </div>
      </header>

      {post.text ? (
        <p className="relative mt-3 whitespace-pre-wrap break-words text-[15px] font-medium leading-[1.6] text-on-surface">
          {post.text}
        </p>
      ) : null}

      {post.images.length > 0 ? (
        <div className="relative mt-3 grid grid-cols-2 gap-2">
          {post.images.map((url, index) => (
            <button
              key={`${post.id}-${index}`}
              type="button"
              className={`tap overflow-hidden rounded-[20px] border border-outline-variant/40 bg-surface-container ${
                post.images.length === 1 ? 'col-span-2' : ''
              }`}
              aria-label={`查看第 ${index + 1} 张动态图片`}
              onClick={() => {
                setViewerIndex(index);
                setViewerOpen(true);
              }}
            >
              <MediaImage
                src={url}
                thumbSrc={post.imageThumbs?.[index]}
                group="feed"
                alt="动态图片"
                className={`w-full object-cover ${post.images.length === 1 ? 'max-h-72' : 'max-h-48'}`}
              />
            </button>
          ))}
        </div>
      ) : null}

      <div className="relative mt-3.5 flex items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          className={
            likedByMe
              ? 'h-10 min-h-10 rounded-full bg-blush-container px-4 text-sm font-extrabold text-on-blush-container hover:bg-blush-container/80 active:bg-blush-container/70'
              : 'h-10 min-h-10 rounded-full bg-surface-container px-4 text-sm font-extrabold text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
          }
          aria-pressed={likedByMe}
          disabled={offline}
          onClick={handleLike}
        >
          <Heart className={likedByMe ? 'h-4 w-4 fill-current' : 'h-4 w-4'} aria-hidden="true" />
          {post.likedBy.length > 0 ? post.likedBy.length : '点赞'}
        </Button>
        <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface-container px-3.5 text-xs font-bold text-on-surface-variant">
          <MessageSquare className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          {visibleComments.length} 条评论
        </span>
      </div>

      <div className="relative mt-2.5 space-y-2.5">
        {loading ? null : visibleComments.length > 0 ? (
          <ul className="space-y-2 rounded-[20px] bg-surface-container-low px-3.5 py-3">
            {visibleComments.map((comment) => (
              <li key={comment.id} className="text-[13px] leading-relaxed text-on-surface">
                <span className="font-extrabold">{comment.authorNickname}：</span>
                {comment.text}
                {canModerate(
                  { id: currentUser.id, role: currentUser.role },
                  comment.authorId,
                  post.ownerId,
                ) ? (
                  <button
                    type="button"
                    className={`tap ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold disabled:opacity-50 ${
                      confirmingComment === comment.id
                        ? 'bg-error-container text-on-error-container'
                        : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                    disabled={offline}
                    onClick={() => handleDeleteComment(comment.id)}
                  >
                    {confirmingComment === comment.id ? '确认删除' : '删除'}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <form onSubmit={handleComment} className="flex items-center gap-2">
          <Input
            value={commentText}
            onChange={(event) => setCommentText(event.target.value)}
            placeholder={offline ? '离线时只能浏览' : '写评论…'}
            maxLength={200}
            aria-label="评论内容"
            disabled={offline}
            className="min-w-0 flex-1"
          />
          <Button
            type="submit"
            size="icon"
            aria-label="发送评论"
            className="h-[52px] w-[52px] min-h-[52px] shrink-0"
            disabled={offline || !commentText.trim()}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>
        {commentError ? <p className="text-xs font-semibold text-error">{commentError}</p> : null}
        {offline ? (
          <p className="text-xs font-medium text-on-surface-variant">离线时只能查看已缓存的动态和评论。</p>
        ) : null}
      </div>

      {viewerOpen ? (
        <ImageViewer
          images={post.images}
          thumbnails={post.imageThumbs}
          group="feed"
          index={viewerIndex}
          open
          onOpenChange={setViewerOpen}
        />
      ) : null}
    </article>
  );
}
