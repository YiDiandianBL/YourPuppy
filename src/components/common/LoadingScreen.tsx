import { PawPrint } from 'lucide-react';
import { Spinner } from '@/components/ui/spinner';

export default function LoadingScreen() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 py-12">
      <div className="relative flex h-20 w-20 rotate-[-4deg] items-center justify-center overflow-hidden rounded-[28px] bg-primary text-on-primary shadow-[0_6px_0_rgba(62,31,14,0.16)]">
        <span className="m3-sunburst absolute inset-0 text-primary-container" aria-hidden="true" />
        <PawPrint className="relative h-8 w-8" strokeWidth={2.4} aria-hidden="true" />
        <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-sun text-on-sun ring-[3px] ring-primary">
          <Spinner className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className="flex items-center gap-1.5" aria-hidden="true">
        <span className="h-2 w-2 animate-bounce rounded-full bg-brand-orange [animation-delay:-0.3s]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-secondary [animation-delay:-0.15s]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-tertiary-container" />
      </div>
    </div>
  );
}
