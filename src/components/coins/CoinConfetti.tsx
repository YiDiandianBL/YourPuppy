import { useMemo, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

export interface ConfettiBurst {
  key: number;
  x: number;
  y: number;
}

const COLORS = ['#FFD45C', '#FF6B35', '#FFDBCB', '#E9DDFF', '#C8F4E4', '#FFF8F4'];

/** 固定种子的伪随机：同一 burst 下粒子位置稳定，不依赖 Math.random。 */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

interface CoinConfettiProps {
  burst: ConfettiBurst | null;
}

/**
 * Good Boy 成功时的撒花：从按钮位置向上散开一小簇彩纸和小爪印。
 * 纯 CSS 动画，900ms 后由父组件卸载；系统开启「减少动态效果」时直接不渲染。
 */
export default function CoinConfetti({ burst }: CoinConfettiProps) {
  const pieces = useMemo(() => {
    if (!burst) return [];
    const random = seededRandom(burst.key);
    return Array.from({ length: 30 }, (_, index) => {
      const angle = ((-165 + random() * 150) * Math.PI) / 180;
      const distance = 80 + random() * 170;
      return {
        id: index,
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance,
        rotation: Math.round(180 + random() * 540) * (random() > 0.5 ? 1 : -1),
        color: COLORS[index % COLORS.length],
        size: 6 + random() * 6,
        delay: random() * 70,
        duration: 760 + random() * 320,
        paw: index % 6 === 0,
      };
    });
  }, [burst]);

  if (!burst || typeof document === 'undefined') return null;

  return createPortal(
    <div className="coin-confetti" data-testid="coin-confetti" aria-hidden="true">
      {pieces.map((piece) => (
        <span
          key={piece.id}
          className={piece.paw ? 'coin-confetti__piece coin-confetti__piece--paw' : 'coin-confetti__piece'}
          style={
            {
              left: burst.x,
              top: burst.y,
              '--dx': `${piece.dx}px`,
              '--dy': `${piece.dy}px`,
              '--rot': `${piece.rotation}deg`,
              '--delay': `${piece.delay}ms`,
              '--duration': `${piece.duration}ms`,
              '--size': `${piece.size}px`,
              '--confetti-color': piece.color,
            } as CSSProperties
          }
        >
          {piece.paw ? '🐾' : ''}
        </span>
      ))}
    </div>,
    document.body,
  );
}
