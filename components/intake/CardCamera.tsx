'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Longest edge of a card photo: enough to read small print, small enough to upload fast. */
const MAX_EDGE = 1600;

/**
 * A live camera framed for a card (an ID or an insurance card), and one button.
 *
 * The kiosk uses the iPad's front camera — the one facing the patient — so its preview is mirrored,
 * as people expect a camera facing them to be; the photo itself is NOT mirrored, so the card's text
 * reads the right way round. The desk's webcam works the same way. Calls `onCapture` with a JPEG
 * data URL.
 */
export function CardCamera({
  onCapture, onCancel, facing = 'user', large = false, captureLabel = 'Take photo', cancelLabel = 'Cancel',
}: {
  onCapture: (dataUrl: string) => void;
  onCancel: () => void;
  facing?: 'user' | 'environment';
  /** The kiosk's big touch targets. */
  large?: boolean;
  captureLabel?: string;
  cancelLabel?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const mirrored = facing === 'user';

  useEffect(() => {
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('The camera is not available on this device.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then((stream) => {
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch(() => setError('The camera is not available. Allow camera access, or upload a file instead.'));
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [facing]);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const scale = Math.min(1, MAX_EDGE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL('image/jpeg', 0.92));
  }

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div className={cn('relative aspect-[4/3] w-full overflow-hidden bg-black', large ? 'rounded-3xl border-4 border-primary/30' : 'rounded-lg border')}>
        {error ? (
          <div className={cn('flex h-full items-center justify-center p-6 text-center text-white', large ? 'text-lg' : 'text-sm')}>{error}</div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              onLoadedData={() => setReady(true)}
              className={cn('h-full w-full object-cover', mirrored && '-scale-x-100')}
            />
            {/* A card's shape (ID-1, 85.6 × 54 mm), so the person knows how close to hold it. */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
              <div className="aspect-[85.6/54] w-[78%] rounded-2xl border-4 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          </>
        )}
      </div>
      <div className={cn('flex w-full flex-col gap-3 sm:flex-row sm:justify-center', !large && 'sm:justify-end')}>
        <Button
          type="button"
          size={large ? 'lg' : 'sm'}
          className={cn(large && 'h-16 px-10 text-xl')}
          onClick={capture}
          disabled={!!error || !ready}
        >
          <Camera className={cn('mr-2', large ? 'h-6 w-6' : 'h-4 w-4')} /> {captureLabel}
        </Button>
        <Button
          type="button"
          size={large ? 'lg' : 'sm'}
          variant="outline"
          className={cn(large && 'h-16 px-10 text-xl')}
          onClick={onCancel}
        >
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}
