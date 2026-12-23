import { useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { pickImages } from '@/lib/image';

interface ImagePickerProps {
  images: string[];
  onChange: (images: string[]) => void;
  disabled?: boolean;
}

export default function ImagePicker({ images, onChange, disabled }: ImagePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setError('');
    const result = await pickImages(files, images.length);
    if (result.error) setError(result.error);
    if (result.urls.length > 0) onChange([...images, ...result.urls]);
    event.target.value = '';
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2.5">
        {images.map((url, index) => (
          <div key={`${url.slice(0, 24)}-${index}`} className="relative">
            <img
              src={url}
              alt={`已选图片 ${index + 1}`}
              className="h-[68px] w-[68px] rounded-[20px] border-2 border-surface-container-lowest object-cover shadow-sm ring-1 ring-outline-variant/45"
            />
            <button
              type="button"
              aria-label={`移除图片 ${index + 1}`}
              className="tap absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-on-surface text-surface shadow-sm ring-2 ring-surface-container-lowest"
              onClick={() => onChange(images.filter((_, i) => i !== index))}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11 rounded-full border-dashed border-primary/35 bg-primary-container px-4 text-[13px] font-extrabold text-on-primary-container hover:bg-primary-container/80"
          disabled={disabled || images.length >= 3}
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          图片
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="选择图片"
          onChange={handleFiles}
        />
      </div>
      {error ? <p className="text-xs font-semibold text-error">{error}</p> : null}
    </div>
  );
}
