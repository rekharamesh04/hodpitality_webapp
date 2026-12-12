'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Camera, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Longest edge of a card photo: enough to read small print, small enough to upload fast. */
const MAX_EDGE = 1600;
/** The pause between frames handed to `onFrame`: a few a second, so an iPad stays responsive. */
const FRAME_GAP_MS = 250;
/** How long the frame shows green once `onFrame` has found what it looked for, before moving on. */
const FOUND_PAUSE_MS = 600;

/**
 * A live camera framed for a card (an ID or an insurance card), and one button.
 *
 * The kiosk uses the iPad's front camera — the one facing the patient — so its preview is mirrored,
 * as people expect a camera facing them to be; the photo itself is NOT mirrored, so the card's text
 * reads the right way round. The desk's webcam works the same way. Calls `onCapture` with a JPEG
 * data URL.
 *
 * `onFrame`, when given, is shown each frame at the camera's full resolution, one at a time, while the
 * camera runs (the kiosk looks for a licence's barcode in them). When it answers true, the frame turns
 * green with `foundLabel` and `foundDetail` (what was read, set by the caller inside `onFrame`) for
 * `foundPauseMs`, so the person sees what it read, and that very frame becomes the photo, as if the
 * button had been pressed.
 */
export function CardCamera({
  onCapture, onCancel, onFrame, hint, foundLabel = 'Barcode read', foundDetail, foundPauseMs = FOUND_PAUSE_MS,
  facing = 'user', large = false, captureLabel = 'Take photo', cancelLabel = 'Cancel', manualCapture = true,
}: {
  onCapture: (dataUrl: string) => void;
  onCancel: () => void;
  onFrame?: (frame: ImageData) => Promise<boolean>;
  /** A line under the picture, such as "Looking for the barcode…". */
  hint?: string;
  /** Shown over the green frame once `onFrame` answered true. */
  foundLabel?: string;
  /** What was read, under `foundLabel`: set it in `onFrame` before answering true. */
  foundDetail?: ReactNode;
  /** How long the green frame and `foundDetail` stay up before the photo is handed over. */
  foundPauseMs?: number;
  facing?: 'user' | 'environment';
  /** The kiosk's big touch targets. */
  large?: boolean;
  captureLabel?: string;
  cancelLabel?: string;
  /** False: no photo button; only `onFrame` finding what it looks for takes the picture. */
  manualCapture?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const mirrored = facing === 'user';
  const onFrameRef = useRef(onFrame);
  const onCaptureRef = useRef(onCapture);
  const pauseRef = useRef(foundPauseMs);
  useEffect(() => { onFrameRef.current = onFrame; onCaptureRef.current = onCapture; pauseRef.current = foundPauseMs; });
  const scanning = !!onFrame;
  // Set once a photo is taken, so a frame still being looked at cannot take a second one.
  const taken = useRef(false);
  // `onFrame` found it: the frame is green until the photo is handed over.
  const [found, setFound] = useState(false);
  const handOver = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (handOver.current) clearTimeout(handOver.current); }, []);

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
            setFound(true);
            handOver.current = setTimeout(() => onCaptureRef.current(photo), pauseRef.current);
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
              <div className={cn(
                'flex aspect-[85.6/54] w-[78%] items-center justify-center rounded-2xl border-4 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] transition-colors',
                found ? 'border-solid border-green-500 bg-green-500/20' : 'border-dashed border-white/80',
              )}>
                {found && (
                  <div
                    className={cn(
                      'flex max-w-[92%] flex-col items-center gap-1 rounded-2xl bg-green-600 text-center text-white shadow-lg',
                      large ? 'px-6 py-3' : 'px-3 py-2',
                    )}
                    role="status"
                    aria-live="polite"
                  >
                    <span className={cn('flex items-center gap-2 font-semibold', large ? 'text-2xl' : 'text-sm')}>
                      <Check className={large ? 'h-7 w-7' : 'h-4 w-4'} /> {foundLabel}
                    </span>
                    {foundDetail && <div className={cn('leading-snug', large ? 'text-xl' : 'text-xs')}>{foundDetail}</div>}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      {hint && !error && (
        <p className={cn('text-center text-muted-foreground', large ? 'text-lg' : 'text-sm')} role="status" aria-live="polite">{hint}</p>
      )}
      <div className={cn('flex w-full flex-col gap-3 sm:flex-row sm:justify-center', !large && 'sm:justify-end')}>
        {manualCapture && (
          <Button
            type="button"
            size={large ? 'lg' : 'sm'}
            className={cn(large && 'h-16 px-10 text-xl')}
            onClick={capture}
            disabled={!!error || !ready || found}
          >
            <Camera className={cn('mr-2', large ? 'h-6 w-6' : 'h-4 w-4')} /> {captureLabel}
          </Button>
        )}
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
