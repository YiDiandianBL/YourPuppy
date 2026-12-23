import { Link } from 'react-router-dom';
import { ArrowRight, PawPrint } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function NotFoundPage() {
  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden px-5 pb-14 pt-[calc(env(safe-area-inset-top,0px)+3rem)]">
      {/* 页面级装饰色块（无 Layout 包裹时也有 Puppy Pop 的氛围） */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-16 top-14 h-48 w-48 rounded-full bg-secondary-container"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 bottom-10 h-56 w-56 rounded-[46%] bg-primary-container"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-10 top-24 h-5 w-5 rounded-full bg-sun"
      />

      <div className="relative w-full max-w-md overflow-hidden rounded-[36px] bg-primary px-6 pb-8 pt-9 text-center text-on-primary shadow-[0_8px_0_rgba(62,31,14,0.12)]">
        <span
          aria-hidden="true"
          className="m3-sunburst absolute -right-14 -top-14 h-52 w-52 text-brand-orange"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -left-12 h-40 w-40 rounded-[46%] bg-brand-orange/35"
        />

        <p className="relative m3-eyebrow text-on-primary/75">Oops · 走丢了</p>
        <h1 className="relative mt-1 text-[104px] font-extrabold leading-[0.9] tracking-[-0.07em] tabular-nums">
          404
        </h1>
        <span
          aria-hidden="true"
          className="m3-float relative mx-auto mt-5 flex h-16 w-16 items-center justify-center rounded-[24px] bg-sun text-on-sun shadow-[0_4px_0_rgba(62,31,14,0.2)]"
        >
          <PawPrint className="h-8 w-8" strokeWidth={2.4} />
        </span>

        <p className="relative mt-5 text-[26px] font-extrabold leading-tight tracking-[-0.035em]">
          页面不存在
        </p>
        <p className="relative mx-auto mt-2 max-w-[17rem] text-sm font-medium leading-relaxed text-on-primary/80">
          这条小路没有小狗的脚印，可能页面已经搬走了。
        </p>

        <Button
          asChild
          className="relative mt-6 min-h-12 bg-on-primary px-6 text-primary shadow-[0_3px_0_rgba(62,31,14,0.22)] hover:bg-on-primary/90"
        >
          <Link to="/">
            返回首页
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
