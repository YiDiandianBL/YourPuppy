import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Bone, CloudRain } from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';
import { getCoinEvents, markCoinEventSeen } from '@/lib/repo/coinEvents';
import { notifyDataChanged } from '@/lib/live';
import type { ICoinEvent } from '@/lib/types';

const AUTO_CLOSE_MS = 3400;

const CONFETTI_COLORS = ['#FFD45C', '#FF8A4C', '#FFF8F4', '#FFDBCB', '#E9DDFF', '#C8F4E4'];

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function CelebrationConfetti() {
  const pieces = useMemo(() => {
    const random = seededRandom(20261214);
    return Array.from({ length: 22 }, (_, index) => ({
      id: index,
      left: 4 + random() * 92,
      drift: (random() - 0.5) * 90,
      rotation: 360 + random() * 540,
      duration: 3.4 + random() * 2.4,
      delay: random() * 2.6,
      color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    }));
  }, []);

  return (
    <div className="celebration-confetti" aria-hidden="true">
      {pieces.map((piece) => (
        <span
          key={piece.id}
          className="celebration-confetti__piece"
          style={
            {
              left: `${piece.left}%`,
              '--drift': `${piece.drift}px`,
              '--rot': `${piece.rotation}deg`,
              '--duration': `${piece.duration}s`,
              '--delay': `${piece.delay}s`,
              '--confetti-color': piece.color,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/**
 * 小狗端全屏加币 / 扣币动画（Puppy Pop）：
 * 饱和暖橙 / 天空蓝舞台 + 转动日芒 + 彩纸，中间是一张大圆角「奖状贴纸」。
 * 主人调整后自动出现，播完（或点一下）后标记已看。同一笔只播放一次；离线时下次打开 App 补播。
 */
export default function CoinCelebration() {
  const { user } = useAuth();
  const [event, setEvent] = useState<ICoinEvent | null>(null);

  useEffect(() => {
    if (!user || user.role !== 'puppy') {
      return undefined;
    }
    let alive = true;
    const load = async () => {
      const data = await getCoinEvents();
      if (alive && data.pending) setEvent((current) => current ?? data.pending);
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 5000);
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

  useEffect(() => {
    if (!event) return undefined;
    const timer = window.setTimeout(() => {
      void dismiss();
    }, AUTO_CLOSE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event]);

  async function dismiss() {
    const current = event;
    if (!current) return;
    setEvent(null);
    await markCoinEventSeen(current.id);
    notifyDataChanged();
  }

  if (!user || user.role !== 'puppy') return null;
  if (!event) return null;

  const good = event.type === 'add';
  const sign = good ? '+' : '−';
  const note = event.note || '主人调整了你的 puppy 币';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={good ? 'Good Boy' : 'Bad Boy'}
      data-testid="coin-celebration"
      onClick={() => void dismiss()}
      className={`fixed inset-0 z-[60] flex cursor-pointer flex-col items-center justify-center overflow-hidden px-5 py-8 text-center ${
        good ? 'bg-primary' : 'bg-info'
      }`}
    >
      {/* Stage decoration: sunburst, tonal blobs, floating paws and confetti */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {good ? <CelebrationConfetti /> : null}
        <span
          className={`m3-sunburst absolute -left-24 -top-28 h-[340px] w-[340px] ${
            good ? 'text-sun' : 'text-sky-container'
          }`}
        />
        <span
          className={`absolute -bottom-24 -right-20 h-72 w-72 rounded-[44%] ${
            good ? 'bg-sun/25' : 'bg-sky-container/20'
          }`}
        />
        <span
          className={`absolute right-6 top-10 h-10 w-10 rounded-full ${
            good ? 'bg-sun/70' : 'bg-sky-container/60'
          }`}
        />
        <span
          className={`absolute left-8 bottom-24 h-5 w-5 rounded-full ${
            good ? 'bg-surface-container-lowest/45' : 'bg-sky-container/50'
          }`}
        />
        {['🐾', '🦴', '✨', '🐾', '💛', '🐾', '🦴', '✨'].map((emoji, index) => (
          <span
            key={`${emoji}-${index}`}
            className="coin-float absolute text-3xl opacity-70"
            style={{
              left: `${7 + index * 12}%`,
              top: `${14 + (index % 3) * 21}%`,
              animationDelay: `${index * 0.18}s`,
            }}
          >
            {emoji}
          </span>
        ))}
      </div>

      {/* Sticker card */}
      <div className="m3-pop relative w-full max-w-[336px] rounded-[40px] bg-surface-container-lowest px-6 pb-6 pt-7 text-on-surface shadow-[0_12px_0_rgba(48,18,4,0.22)]">
        <span
          aria-hidden="true"
          className={`absolute -right-3 -top-3 flex h-12 w-12 rotate-12 items-center justify-center rounded-full text-lg shadow-[0_3px_0_rgba(48,18,4,0.16)] ${
            good ? 'bg-sun text-on-sun' : 'bg-sky-container text-on-sky-container'
          }`}
        >
          {good ? '🎉' : '💧'}
        </span>

        <div
          aria-hidden="true"
          className={`mx-auto flex h-[76px] w-[76px] -rotate-3 items-center justify-center rounded-[26px] shadow-[0_4px_0_rgba(62,31,14,0.12)] ${
            good ? 'bg-primary-container text-primary' : 'bg-sky-container text-on-sky-container'
          }`}
        >
          {good ? (
            <Bone className="h-10 w-10 -rotate-12" strokeWidth={2.4} />
          ) : (
            <CloudRain className="h-9 w-9" strokeWidth={2.2} />
          )}
        </div>

        <p
          className={`mt-4 text-[11px] font-extrabold uppercase tracking-[0.24em] ${
            good ? 'text-primary' : 'text-info'
          }`}
        >
          {good ? 'A little treat' : 'Oops, naughty'}
        </p>
        <h2
          className={`coin-pop mt-1 text-[44px] font-extrabold leading-[0.98] tracking-[-0.055em] ${
            good ? 'text-primary' : 'text-info'
          }`}
        >
          {good ? 'Good Boy' : 'Bad Boy'}
        </h2>
        <p className="mt-2.5 flex items-baseline justify-center gap-1.5 font-extrabold leading-none tracking-[-0.055em] tabular-nums">
          <span className="text-[52px] text-on-surface">
            {sign}
            {event.amount}
          </span>
          <span className="text-2xl font-bold tracking-normal text-on-surface-variant">币</span>
        </p>

        <div className="coin-rise mt-5 rounded-[24px] bg-surface-container-low px-4 py-3.5">
          <p className="text-[15px] font-bold leading-6 text-on-surface">{note}</p>
          <p className="mt-1.5 text-xs font-semibold text-on-surface-variant">
            来自 {event.operatorNickname}
          </p>
        </div>
      </div>

      <p
        className={`relative mt-6 text-xs font-bold tracking-[0.08em] ${
          good ? 'text-on-primary/85' : 'text-info-foreground/80'
        }`}
      >
        点一下收起
      </p>
    </div>
  );
}
