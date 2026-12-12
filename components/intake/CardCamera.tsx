'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Longest edge of a card photo: enough to read small print, small enough to upload fast. */
const MAX_EDGE = 1600;
/** The pause between frames handed to `onFrame`: a few a second, so an iPad stays responsive. */
const FRAME_GAP_MS = 250;

/**
 * A live camera framed for a card (an ID or an insurance card), and one button.
 *
 * The kiosk uses the iPad's front camera — the one facing the patient — so its preview is mirrored,
 * as people expect a camera facing them to be; the photo itself is NOT mirrored, so the card's text
 * reads the right way round. The desk's webcam works the same way. Calls `onCapture` with a JPEG
 * data URL.
 *
 * `onFrame`, when given, is shown each frame at the camera's full resolution, one at a time, while the
 * camera runs (the kiosk looks for a licence's barcode in them). When it answers true, that very frame
 * becomes the photo, as if the button had been pressed.
 */
export function CardCamera({
  onCapture, onCancel, onFrame, hint, facing = 'user', large = false, captureLabel = 'Take photo', cancelLabel = 'Cancel',
}: {
  onCapture: (dataUrl: string) => void;
  onCancel: () => void;
  onFrame?: (frame: ImageData) => Promise<boolean>;
  /** A line under the picture, such as "Looking for the barcode…". */
  hint?: string;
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
  const onFrameRef = useRef(onFrame);
  const onCaptureRef = useRef(onCapture);
  useEffect(() => { onFrameRef.current = onFrame; onCaptureRef.current = onCapture; });
  const scanning = !!onFrame;
  // Set once a photo is taken, so a frame still being looked at cannot take a second one.
  const taken = useRef(false);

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

  /** The photo of `source` (the live video, or a frame already drawn), no larger than MAX_EDGE. */
  function photoOf(source: CanvasImageSource, width: number, height: number): string | null {
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.92);
  }

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || taken.current) return;
    const photo = photoOf(video, video.videoWidth, video.videoHeight);
    if (!photo) return;
    taken.current = true;
    onCaptureRef.current(photo);
  }

  // Frames for `onFrame`, one at a time: the next is drawn only once the last has been answered.
  useEffect(() => {
    if (!scanning || !ready) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const canvas = document.createElement('canvas');
    async function look() {
      const video = videoRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!stopped && !taken.current && video && video.videoWidth && ctx && onFrameRef.current) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        let take = false;
        try {
          take = await onFrameRef.current(ctx.getImageData(0, 0, canvas.width, canvas.height));
        } catch {
          take = false;
        }
        if (stopped || taken.current) return;
        if (take) {
          const photo = photoOf(canvas, canvas.width, canvas.height);
          if (photo) {
            taken.current = true;
            onCaptureRef.current(photo);
            return;
          }
        }
      }
      if (!stopped) timer = setTimeout(look, FRAME_GAP_MS);
    }
    timer = setTimeout(look, FRAME_GAP_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [scanning, ready]);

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
      {hint && !error && (
        <p className={cn('text-center text-muted-foreground', large ? 'text-lg' : 'text-sm')} role="status" aria-live="polite">{hint}</p>
      )}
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
