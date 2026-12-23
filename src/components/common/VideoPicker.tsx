import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Video as VideoIcon, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VIDEO_INPUT_ACCEPT, validateVideoFile } from '@/lib/video';

interface VideoPickerProps {
  video: File | null;
  onChange: (video: File | null) => void;
  disabled?: boolean;
}

/** 聊天里的视频选择：一次一个，选中后先给本地预览，发送时才上传。 */
export default function VideoPicker({ video, onChange, disabled }: VideoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!video) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 视频被移除后清掉旧预览地址
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(video);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [video]);

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = validateVideoFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    onChange(file);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {video ? (
          <div className="relative">
            {previewUrl ? (
              <video
                src={previewUrl}
                controls
                muted
                playsInline
                preload="metadata"
                title={video.name}
                aria-label="已选视频预览"
                className="h-16 w-28 rounded-lg border border-border bg-black object-cover"
              />
            ) : (
              <div className="flex h-16 w-28 items-center justify-center rounded-lg border border-border bg-muted text-xs text-muted-foreground">
                视频
              </div>
            )}
            <button
              type="button"
              aria-label="移除视频"
              disabled={disabled}
              className="absolute -right-1.5 -top-1.5 rounded-full bg-foreground p-0.5 text-background disabled:opacity-50"
              onClick={() => {
                setError('');
                onChange(null);
              }}
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => {
              setError('');
              inputRef.current?.click();
            }}
          >
            <VideoIcon className="mr-1 h-4 w-4" aria-hidden="true" />
            视频
          </Button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={VIDEO_INPUT_ACCEPT}
          hidden
          aria-label="选择视频"
          onChange={handleFiles}
        />
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
