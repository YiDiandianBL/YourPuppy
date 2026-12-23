import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Play, VideoOff } from 'lucide-react';
import { getMediaObjectUrl } from '@/lib/media-cache';

type Phase = 'idle' | 'loading' | 'ready' | 'error';

interface MediaVideoProps {
  src: string;
  className?: string;
}

/**
 * 聊天视频：先显示播放按钮，点开后才带登录态拉取，避免打开会话就把大文件全下载下来。
 * 拉到的 Blob 走现有媒体缓存，播放过且仍在有效期内的视频断网也能看。
 */
export default function MediaVideo({ src, className = '' }: MediaVideoProps) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [url, setUrl] = useState<string | null>(null);
  const aliveRef = useRef(true);
  const objectUrlRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const loadingRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      loadSeqRef.current += 1;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    loadSeqRef.current += 1;
    loadingRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 切换视频地址时清掉上一个视频的加载状态
    setPhase('idle');
    setUrl(null);
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, [src]);

  const load = async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    const seq = ++loadSeqRef.current;
    setPhase('loading');
    let nextUrl: string | null = null;
    try {
      nextUrl = await getMediaObjectUrl(src, 'chat', 120000);
    } catch {
      nextUrl = null;
    }
    if (seq === loadSeqRef.current) loadingRef.current = false;
    if (!aliveRef.current || seq !== loadSeqRef.current) {
      if (nextUrl) URL.revokeObjectURL(nextUrl);
      return;
    }
    if (!nextUrl) {
      setPhase('error');
      return;
    }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = nextUrl;
    setUrl(nextUrl);
    setPhase('ready');
  };

  if (phase === 'ready' && url) {
    return (
      <video
        src={url}
        controls
        autoPlay
        playsInline
        preload="metadata"
        aria-label="聊天视频"
        className={`block max-h-80 w-56 max-w-full rounded-xl bg-black object-contain ${className}`}
      />
    );
  }

  const failed = phase === 'error';
  return (
    <button
      type="button"
      onClick={() => void load()}
      className={`relative flex aspect-video w-56 max-w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-stone-800 via-stone-900 to-black text-white ${className}`}
    >
      {phase === 'loading' ? (
        <LoaderCircle className="h-7 w-7 animate-spin" aria-hidden="true" />
      ) : failed ? (
        <VideoOff className="h-7 w-7 opacity-80" aria-hidden="true" />
      ) : (
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 backdrop-blur">
          <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
        </span>
      )}
      <span className="absolute bottom-1.5 left-2 text-[11px] font-medium text-white/85">
        {phase === 'loading' ? '视频加载中…' : failed ? '加载失败，点击重试' : '点击播放视频'}
      </span>
    </button>
  );
}
