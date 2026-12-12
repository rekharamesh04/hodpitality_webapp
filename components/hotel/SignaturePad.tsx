'use client';

import { useEffect, useRef } from 'react';
import { Eraser } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** The drawing's own size. The canvas is scaled to its box by CSS, so turning an iPad never distorts or clears it. */
const WIDTH = 1200;
const HEIGHT = 400;
/** Less ink than this (in drawing units) is a tap or a dot, not a signature. */
const MIN_INK = 150;

/**
 * A box to sign in with a finger, a stylus or a mouse.
 *
 * Calls `onChange` with the signature as a PNG data URL after each stroke, or null once cleared
 * (or while there is too little ink to be a signature). The picture has a white background, so it
 * reads the same on a dark screen and in print.
 */
export function SignaturePad({
  onChange, large = false, label = 'Sign here', disabled = false,
}: {
  onChange: (dataUrl: string | null) => void;
  /** The kiosk's bigger box and button. */
  large?: boolean;
  label?: string;
  disabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const ink = useRef(0);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  function context() {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return null;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 5;
    return ctx;
  }

  function blank() {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ink.current = 0;
  }

  useEffect(() => { blank(); }, []);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * HEIGHT,
    };
  }

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = point(e);
    last.current = p;
    const ctx = context();
    if (!ctx) return;
    // A dot where the pen went down, so a short stroke still shows.
    ctx.beginPath();
    ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#111827';
    ctx.fill();
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    e.preventDefault();
    const ctx = context();
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ink.current += Math.hypot(p.x - last.current.x, p.y - last.current.y);
    last.current = p;
  }

  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    onChangeRef.current(ink.current >= MIN_INK ? canvas.toDataURL('image/png') : null);
  }

  function clear() {
    blank();
    onChangeRef.current(null);
  }

  return (
    <div className="w-full space-y-2">
      <div className={cn('relative w-full overflow-hidden rounded-2xl border-2 border-dashed bg-white', large ? 'border-primary/50' : 'border-border')}>
        <canvas
          ref={canvasRef}
          width={WIDTH}
          height={HEIGHT}
          role="img"
          aria-label={`${label}: draw your signature with a finger, a stylus or the mouse`}
          className={cn('block aspect-[3/1] w-full', disabled ? 'cursor-not-allowed opacity-60' : 'cursor-crosshair')}
          style={{ touchAction: 'none' }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={end}
        />
        <div className="pointer-events-none absolute inset-x-6 bottom-[22%] border-b border-gray-300" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-[8%] left-6 text-xs uppercase tracking-widest text-gray-400" aria-hidden="true">
          {label}
        </span>
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size={large ? 'lg' : 'sm'} className={large ? 'text-lg' : undefined} onClick={clear} disabled={disabled}>
          <Eraser className={cn('mr-2', large ? 'h-5 w-5' : 'h-4 w-4')} aria-hidden="true" /> Clear
        </Button>
      </div>
    </div>
  );
}
