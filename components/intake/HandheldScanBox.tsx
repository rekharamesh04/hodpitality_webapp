'use client';

import { useEffect, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { scannerTextProblem } from '@/lib/licence-barcode';
import type { LicenceParser } from '@/lib/licence-reader';
import { cn } from '@/lib/utils';

/** A scanner types a whole licence in well under a second; this long without a key means it has finished. */
const SCAN_DONE_MS = 400;

/**
 * Takes a licence's barcode from a handheld 2D barcode scanner at the desk.
 *
 * Such scanners act as a keyboard: they "type" the barcode's text into whatever has focus. This box
 * is a hidden text area that keeps the focus, waits until the typing stops, and parses what came in.
 * The text never leaves the browser and is cleared at once, read or not; it is not shown, because it
 * holds the whole licence (address, licence number) and the desk's screen can be seen.
 */
export function HandheldScanBox<T>({
  parse, onRead, autoFocus = true,
}: {
  parse: LicenceParser<T>;
  onRead: (value: T) => void;
  autoFocus?: boolean;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [focused, setFocused] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const onReadRef = useRef(onRead);
  useEffect(() => { onReadRef.current = onRead; });
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // A dialog moves the focus to its first button as it opens, after this box has mounted: take it
  // back once it has, or the scanner would type into nothing.
  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => area.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [autoFocus]);

  function finish() {
    const el = area.current;
    if (!el) return;
    const text = el.value;
    el.value = '';
    setReceiving(false);
    const value = parse(text);
    if (value) {
      setProblem(null);
      onReadRef.current(value);
    } else {
      setProblem(scannerTextProblem(text) ?? 'Nothing was read. Scan the large barcode on the back of the license.');
    }
  }

  return (
    <div
      className={cn(
        'relative flex min-h-36 w-full cursor-text flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-4 text-center',
        focused ? 'border-primary bg-primary/5' : 'border-muted-foreground/30',
      )}
      onClick={() => area.current?.focus()}
    >
      <ScanLine className={cn('h-8 w-8', focused ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
      <p className="text-sm font-medium" role="status" aria-live="polite">
        {receiving ? 'Reading…' : focused ? 'Ready: scan the barcode on the back of the license now' : 'Click here, then scan'}
      </p>
      <p className="text-xs text-muted-foreground">Works with a USB or Bluetooth 2D barcode scanner (PDF417).</p>
      {problem && <p className="text-xs text-destructive">{problem}</p>}
      <textarea
        ref={area}
        aria-label="Handheld barcode scanner input"
        autoFocus={autoFocus}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        className="absolute inset-0 h-full w-full resize-none cursor-text opacity-0"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onInput={() => {
          setReceiving(true);
          setProblem(null);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(finish, SCAN_DONE_MS);
        }}
      />
    </div>
  );
}
