import { PawPrint } from 'lucide-react';

interface InProgressProps {
  title: string;
  description: string;
}

/** 骨架阶段的占位内容，随各里程碑替换为真实页面 */
export default function InProgress({ title, description }: InProgressProps) {
  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-[32px] border border-dashed border-outline-variant bg-surface-container-low px-6 py-10 text-center">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-primary-container/70"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 -left-8 h-24 w-24 rounded-[42%] bg-secondary-container/80"
      />
      <span
        aria-hidden="true"
        className="m3-float relative mb-4 flex h-14 w-14 items-center justify-center rounded-[22px] bg-sun text-on-sun shadow-[0_4px_0_rgba(62,31,14,0.14)]"
      >
        <PawPrint className="h-6 w-6" strokeWidth={2.4} />
      </span>
      <p className="relative text-[17px] font-extrabold tracking-[-0.02em] text-on-surface">{title}</p>
      <p className="relative mt-1.5 max-w-sm text-[13px] leading-relaxed text-on-surface-variant">
        {description}
      </p>
    </div>
  );
}
