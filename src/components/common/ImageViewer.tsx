import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { toast } from 'sonner';
import { saveImageToDevice } from '@/lib/native-media';
import MediaImage from '@/components/common/MediaImage';
import type { MediaGroup } from '@/lib/media-cache';

interface ImageViewerProps {
  images: string[];
  index: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  thumbnails?: string[];
  group?: MediaGroup;
}

interface IGesture {
  mode: 'swipe' | 'pinch' | 'pan' | null;
  startX: number;
  startY: number;
  startDistance: number;
  startScale: number;
  startOffsetX: number;
  startOffsetY: number;
  moved: boolean;
}

const MAX_SCALE = 4;

export default function ImageViewer({
  images,
  index,
  open,
  onOpenChange,
  thumbnails,
  group = 'other',
}: ImageViewerProps) {
  const [current, setCurrent] = useState(index);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<IGesture>({
    mode: null,
    startX: 0,
    startY: 0,
    startDistance: 0,
    startScale: 1,
    startOffsetX: 0,
    startOffsetY: 0,
    moved: false,
  });

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false);
      if (event.key === 'ArrowLeft') {
        setCurrent((value) => Math.max(0, value - 1));
        setScale(1);
        setOffset({ x: 0, y: 0 });
      }
      if (event.key === 'ArrowRight') {
        setCurrent((value) => Math.min(images.length - 1, value + 1));
        setScale(1);
        setOffset({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, images.length, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const previous = window.__puppyHandleBack;
    window.__puppyHandleBack = () => {
      onOpenChange(false);
      return 'handled';
    };
    return () => {
      window.__puppyHandleBack = previous;
    };
  }, [open, onOpenChange]);

  const resetTransform = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const goTo = (next: number) => {
    if (next < 0 || next >= images.length) return;
    setCurrent(next);
    resetTransform();
  };

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touches = event.touches;
    setDragging(true);
    gesture.current.moved = false;
    if (touches.length >= 2) {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      gesture.current = {
        ...gesture.current,
        mode: 'pinch',
        startDistance: Math.hypot(dx, dy),
        startScale: scale,
        startOffsetX: offset.x,
        startOffsetY: offset.y,
      };
      return;
    }
    gesture.current = {
      ...gesture.current,
      mode: scale > 1.01 ? 'pan' : 'swipe',
      startX: touches[0].clientX,
      startY: touches[0].clientY,
      startOffsetX: offset.x,
      startOffsetY: offset.y,
    };
  };

  const onTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const touches = event.touches;
    const state = gesture.current;
    if (state.mode === 'pinch' && touches.length >= 2) {
      event.preventDefault();
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      const distance = Math.hypot(dx, dy);
      const ratio = state.startDistance > 0 ? distance / state.startDistance : 1;
      const nextScale = Math.min(MAX_SCALE, Math.max(1, state.startScale * ratio));
      setScale(nextScale);
      if (nextScale <= 1.01) setOffset({ x: 0, y: 0 });
      state.moved = true;
      return;
    }
    if (state.mode === 'pan' && touches.length === 1) {
      event.preventDefault();
      setOffset({
        x: state.startOffsetX + touches[0].clientX - state.startX,
        y: state.startOffsetY + touches[0].clientY - state.startY,
      });
      state.moved = true;
    }
  };

  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const state = gesture.current;
    setDragging(false);
    if (state.mode === 'pinch') {
      if (scale <= 1.02) resetTransform();
      state.mode = null;
      return;
    }
    if (state.mode === 'swipe' && event.changedTouches.length === 1) {
      const dx = event.changedTouches[0].clientX - state.startX;
      const dy = event.changedTouches[0].clientY - state.startY;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        goTo(dx > 0 ? current - 1 : current + 1);
      }
    }
    state.mode = null;
  };

  const saveCurrent = async () => {
    if (saving || !images[current]) return;
    setSaving(true);
    const result = await saveImageToDevice(images[current], current);
    setSaving(false);
    if (!result.ok) {
      toast.error(result.message ?? '保存失败');
      return;
    }
    toast.success('已保存到相册');
  };

  if (!open || images.length === 0) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-inverse-surface/95 text-inverse-on-surface"
      role="dialog"
      aria-modal="true"
      aria-label="查看图片"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{ touchAction: 'none' }}
    >
      <div className="safe-top flex items-center justify-between px-4 py-3">
        <span className="rounded-full bg-inverse-on-surface/15 px-3.5 py-1.5 text-xs font-extrabold tabular-nums text-inverse-on-surface">
          {current + 1} / {images.length}
        </span>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="tap flex h-11 w-11 items-center justify-center rounded-full bg-inverse-on-surface/15 text-inverse-on-surface active:bg-inverse-on-surface/25"
          aria-label="关闭图片"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <MediaImage
          src={images[current]}
          thumbSrc={thumbnails?.[current]}
          group={group}
          variant="original"
          alt={`图片 ${current + 1}`}
          draggable={false}
          className="max-h-full max-w-full select-none object-contain"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transition: dragging ? 'none' : 'transform 120ms ease-out',
          }}
          onDoubleClick={() => {
            if (scale > 1.01) resetTransform();
            else setScale(2);
          }}
        />

        {images.length > 1 ? (
          <>
            <button
              type="button"
              onClick={() => goTo(current - 1)}
              disabled={current === 0}
              className="tap absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-inverse-on-surface/15 text-inverse-on-surface active:bg-inverse-on-surface/25 disabled:opacity-25"
              aria-label="上一张"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => goTo(current + 1)}
              disabled={current === images.length - 1}
              className="tap absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-inverse-on-surface/15 text-inverse-on-surface active:bg-inverse-on-surface/25 disabled:opacity-25"
              aria-label="下一张"
            >
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>

      <div className="safe-bottom flex items-center justify-center px-4 pb-5 pt-2">
        <button
          type="button"
          onClick={() => void saveCurrent()}
          disabled={saving}
          className="tap inline-flex min-h-12 items-center gap-2 rounded-full bg-sun px-6 py-3 text-sm font-extrabold text-on-sun shadow-[0_4px_0_rgba(0,0,0,0.25)] active:shadow-none disabled:opacity-60"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {saving ? '保存中…' : '保存到相册'}
        </button>
      </div>
    </div>,
    document.body,
  );
}
