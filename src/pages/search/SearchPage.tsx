import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  CloudOff,
  Loader2,
  MessageCircle,
  MessageSquare,
  MessagesSquare,
  Newspaper,
  Search,
  SearchX,
  Sparkles,
  X,
} from 'lucide-react';
import EmptyState from '@/components/common/EmptyState';
import PageHeader from '@/components/common/PageHeader';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/auth-context';
import {
  searchLocal,
  SEARCH_KIND_LABEL,
  type ILocalSearchResult,
  type SearchKind,
} from '@/lib/local-search';

const SUGGESTED_TERMS = ['小狗', '主人', '晚安', '哈哈'];

const SUGGESTION_TONES = [
  'bg-secondary-container text-on-secondary-container',
  'bg-sky-container text-on-sky-container',
  'bg-blush-container text-on-blush-container',
  'bg-lemon-container text-on-lemon-container',
];

const KIND_STYLE: Record<
  SearchKind,
  { icon: typeof MessageCircle; tile: string; well: string }
> = {
  chat: {
    icon: MessageCircle,
    tile: 'bg-sky-container text-on-sky-container',
    well: 'bg-sky-container text-on-sky-container',
  },
  conversation: {
    icon: MessagesSquare,
    tile: 'bg-secondary-container text-on-secondary-container',
    well: 'bg-secondary-container text-on-secondary-container',
  },
  post: {
    icon: Newspaper,
    tile: 'bg-primary-container text-on-primary-container',
    well: 'bg-primary-container text-on-primary-container',
  },
  comment: {
    icon: MessageSquare,
    tile: 'bg-blush-container text-on-blush-container',
    well: 'bg-blush-container text-on-blush-container',
  },
  status: {
    icon: Sparkles,
    tile: 'bg-lemon-container text-on-lemon-container',
    well: 'bg-lemon-container text-on-lemon-container',
  },
};

export default function SearchPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ILocalSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(async () => {
      if (!query.trim()) {
        setResults([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      setResults(await searchLocal(query, user.role));
      setSearching(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, user]);

  const trimmedQuery = query.trim();
  const showCount = !searching && Boolean(trimmedQuery) && results.length > 0;

  // 按结果类型分组，保留最早出现的类型顺序（结果本身按时间倒序）。
  const groups: { kind: SearchKind; items: ILocalSearchResult[] }[] = [];
  for (const result of results) {
    const group = groups.find((item) => item.kind === result.kind);
    if (group) group.items.push(result);
    else groups.push({ kind: result.kind, items: [result] });
  }

  const clearQuery = () => {
    setQuery('');
    inputRef.current?.focus();
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-[calc(env(safe-area-inset-top,0px)+1rem)]">
      <div className="space-y-5">
      <PageHeader
        title="搜索"
        description="只搜索已经缓存到本机的内容"
        action={
          showCount ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-container px-3 py-1.5 text-xs font-extrabold tabular-nums text-on-primary-container">
              <Search className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
              {results.length} 条结果
            </span>
          ) : undefined
        }
      />

      {/* 大号胶囊搜索框：圆形搜索图标 + 原生清空按钮 */}
      <div className="flex items-center gap-2 rounded-full border-2 border-outline-variant/70 bg-surface-container-lowest p-2 shadow-[0_4px_0_rgba(62,31,14,0.07)] transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:shadow-[0_0_0_4px_rgba(166,58,12,0.13)]">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary shadow-[0_2px_0_rgba(62,31,14,0.16)]"
        >
          <Search className="h-5 w-5" strokeWidth={2.5} />
        </span>
        <Input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜聊天、动态、评论、状态…"
          className="h-11! min-h-11! min-w-0 flex-1 basis-0 rounded-full! border-0! bg-transparent! px-1! py-0! font-semibold shadow-none! focus:border-transparent! focus:shadow-none! focus-visible:border-transparent! focus-visible:shadow-none! focus-visible:outline-none!"
          autoFocus
        />
        {query ? (
          <button
            type="button"
            onClick={clearQuery}
            aria-label="清空搜索"
            className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface"
          >
            <X className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {!trimmedQuery ? (
        <div className="space-y-5">
          <section className="relative overflow-hidden rounded-[28px] bg-tertiary-container p-4 text-on-tertiary-container">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-white/35"
            />
            <div className="relative flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-on-tertiary-container/10">
                <CloudOff className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
              </span>
              <p className="min-w-0 flex-1 pt-0.5 text-sm font-semibold leading-relaxed">
                断网也能搜。这里只包含你打开过的会话、加载过的动态和评论，以及首页看过的状态。
              </p>
            </div>
          </section>

          <section aria-label="搜索建议" className="space-y-2.5">
            <div className="flex items-center gap-1.5 px-1">
              <Sparkles className="h-4 w-4 text-primary" strokeWidth={2.3} aria-hidden="true" />
              <h2 className="text-[17px] font-extrabold tracking-[-0.02em] text-on-surface">
                试试搜索
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_TERMS.map((term, index) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className={`tap inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold ${
                    SUGGESTION_TONES[index % SUGGESTION_TONES.length]
                  }`}
                >
                  <Search className="h-3.5 w-3.5 opacity-70" strokeWidth={2.5} aria-hidden="true" />
                  {term}
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : searching ? (
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-surface-container px-4 py-2.5 text-sm font-bold text-on-surface-variant">
            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            搜索中…
          </div>
          <div className="space-y-3" aria-hidden="true">
            {[0, 1].map((item) => (
              <div key={item} className="m3-card flex items-center gap-3 p-3.5">
                <span className="h-12 w-12 shrink-0 animate-pulse rounded-[18px] bg-surface-container-high" />
                <div className="flex-1 space-y-2">
                  <span className="block h-3.5 w-24 animate-pulse rounded-full bg-surface-container-high" />
                  <span className="block h-3 w-40 animate-pulse rounded-full bg-surface-container" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          icon={<SearchX className="h-6 w-6" aria-hidden="true" />}
          title="没有找到相关内容"
          description="换个关键词，或联网打开相关页面后再试。"
        />
      ) : (
        <div className="space-y-6">
          {groups.map(({ kind, items }) => {
            const style = KIND_STYLE[kind];
            const KindIcon = style.icon;
            return (
              <section key={kind} aria-label={SEARCH_KIND_LABEL[kind]}>
                <div className="mb-2.5 flex items-center gap-2 px-1">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full ${style.well}`}
                  >
                    <KindIcon className="h-4 w-4" strokeWidth={2.3} aria-hidden="true" />
                  </span>
                  <h2 className="text-[18px] font-extrabold tracking-[-0.025em] text-on-surface">
                    {SEARCH_KIND_LABEL[kind]}
                  </h2>
                  <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-on-surface-variant">
                    {items.length}
                  </span>
                </div>
                <ul className="space-y-2.5">
                  {items.map((result) => (
                    <li key={`${result.kind}-${result.id}-${result.snippet}`}>
                      <button
                        type="button"
                        onClick={() => navigate(result.path)}
                        className="tap m3-card lift relative flex w-full items-start gap-3 overflow-hidden p-3.5 text-left"
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] text-lg font-extrabold ${style.tile}`}
                        >
                          {result.kind === 'status' ? (
                            <KindIcon className="h-5 w-5" strokeWidth={2.3} />
                          ) : (
                            result.title.trim().slice(0, 1) || (
                              <KindIcon className="h-5 w-5" strokeWidth={2.3} />
                            )
                          )}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-[15px] font-extrabold tracking-[-0.015em] text-on-surface">
                              {result.title}
                            </span>
                            <span className="shrink-0 rounded-full bg-primary-container px-2 py-0.5 text-[10px] font-extrabold text-on-primary-container">
                              {SEARCH_KIND_LABEL[result.kind]}
                            </span>
                          </span>
                          <span className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-on-surface-variant">
                            {result.snippet}
                          </span>
                        </span>
                        <ChevronRight
                          className="mt-3.5 h-4 w-4 shrink-0 text-outline"
                          strokeWidth={2.4}
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
}
