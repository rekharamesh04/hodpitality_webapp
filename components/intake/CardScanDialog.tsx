'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, FileText, RotateCcw, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { CardCamera } from './CardCamera';
import { DOCUMENT_ACCEPT } from '@/services/document.service';
import type { CardImage } from '@/services/intake.service';
import type { CardSide } from '@/constants/intake';

/** Same limit as the documents panel; the upload link refuses larger files anyway. */
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Add an ID or an insurance card at the desk: the front (required) and the back (optional), each
 * from a file — a scan, or a phone photo — or from this computer's camera.
 */
export function CardScanDialog({
  open, onOpenChange, title, description, submitLabel, isSubmitting, onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submitLabel: string;
  isSubmitting?: boolean;
  onSubmit: (front: CardImage, back: CardImage | null) => void;
}) {
  const [front, setFront] = useState<CardImage | null>(null);
  const [back, setBack] = useState<CardImage | null>(null);

  useEffect(() => {
    if (!open) { setFront(null); setBack(null); }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(v) => !isSubmitting && onOpenChange(v)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <SidePicker side="front" value={front} onChange={setFront} disabled={isSubmitting} />
          <SidePicker side="back" value={back} onChange={setBack} disabled={isSubmitting} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={() => front && onSubmit(front, back)} disabled={!front} loading={isSubmitting}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SidePicker({
  side, value, onChange, disabled,
}: {
  side: CardSide;
  value: CardImage | null;
  onChange: (image: CardImage | null) => void;
  disabled?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  // An object URL for a chosen image file, released when it changes.
  useEffect(() => {
    if (value && 'file' in value && value.file.type.startsWith('image/')) {
      const url = URL.createObjectURL(value.file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(value && 'dataUrl' in value ? value.dataUrl : null);
  }, [value]);

  function pick(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (file.size > MAX_BYTES) { setError('That file is larger than 8 MB.'); return; }
    if (!DOCUMENT_ACCEPT.split(',').includes(file.type)) { setError('Use a photo (JPEG, PNG, HEIC) or a PDF.'); return; }
    onChange({ file });
  }

  const label = side === 'front' ? 'Front' : 'Back (optional)';
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      {camera ? (
        <CardCamera
          facing="user"
          onCapture={(dataUrl) => { onChange({ dataUrl }); setCamera(false); }}
          onCancel={() => setCamera(false)}
        />
      ) : value ? (
        <div className="space-y-2">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview, not a hosted image
            <img src={preview} alt={`${label} of the card`} className="aspect-[4/3] w-full rounded-lg border bg-muted object-contain" />
          ) : (
            <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-lg border bg-muted text-sm text-muted-foreground">
              <FileText className="h-8 w-8" aria-hidden="true" />
              {'file' in value ? value.file.name : 'File'}
            </div>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => onChange(null)} disabled={disabled}>
            <RotateCcw className="mr-2 h-4 w-4" /> Replace
          </Button>
        </div>
      ) : (
        <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-3">
          <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={disabled}>
            <Upload className="mr-2 h-4 w-4" /> Upload a file or photo
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setCamera(true)} disabled={disabled}>
            <Camera className="mr-2 h-4 w-4" /> Use this computer&rsquo;s camera
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept={DOCUMENT_ACCEPT}
            className="hidden"
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }}
          />
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
