'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, FileText, Loader2, RotateCcw, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { CardCamera } from './CardCamera';
import { HandheldScanBox } from './HandheldScanBox';
import { DOCUMENT_ACCEPT } from '@/services/document.service';
import type { CardImage } from '@/services/intake.service';
import { formatPlainDate, type CardSide } from '@/constants/intake';
import { licenceDescription, licenceExpired, parseLicenceBarcode, titleCase, type LicenceRead } from '@/lib/licence-barcode';
import { imageFileToPixels, preloadLicenceReader, readLicenceFrame, readLicenceImage } from '@/lib/licence-reader';
import { toLocalDateInput } from '@/lib/utils';

/** Same limit as the documents panel; the upload link refuses larger files anyway. */
const MAX_BYTES = 8 * 1024 * 1024;

/** The name on a licence read, in ordinary capitals: "Rahul Sharma". */
function readName(read: LicenceRead): string {
  return titleCase(`${read.firstName} ${read.lastName}`);
}

/** Where the licence barcode came from: the back's picture, or a handheld scanner. */
type BarcodeRead = { value: LicenceRead; from: 'back' | 'scanner' };

/**
 * Add an ID or an insurance card at the desk: the front (required) and the back (optional), each
 * from a file — a scan, or a phone photo — or from this computer's camera.
 *
 * With `readBarcode` (an ID, at a hospital that reads licence barcodes), the barcode on the back of a
 * US driver's license or state ID is read from the back's picture as it is added, or from a handheld
 * scanner, and goes to the API with the photos — as at the kiosk — so staff can confirm it in one click.
 */
export function CardScanDialog({
  open, onOpenChange, title, description, submitLabel, isSubmitting, onSubmit, readBarcode = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submitLabel: string;
  isSubmitting?: boolean;
  onSubmit: (front: CardImage, back: CardImage | null, barcode: LicenceRead | null) => void;
  readBarcode?: boolean;
}) {
  const [front, setFront] = useState<CardImage | null>(null);
  const [back, setBack] = useState<CardImage | null>(null);
  const [read, setRead] = useState<BarcodeRead | null>(null);
  const [readingFile, setReadingFile] = useState(false);
  const [scanner, setScanner] = useState(false);
  // Each new back picture gets a number, so a slow read of an older one cannot land on a newer one.
  const backVersion = useRef(0);

  useEffect(() => {
    if (!open) {
      setFront(null); setBack(null); setRead(null); setReadingFile(false); setScanner(false);
      backVersion.current += 1;
    } else if (readBarcode) {
      preloadLicenceReader();
    }
  }, [open, readBarcode]);

  /** A new back picture (or none): what the old one's barcode said no longer stands. */
  function changeBack(image: CardImage | null, readFromIt: LicenceRead | null = null) {
    backVersion.current += 1;
    setBack(image);
    setReadingFile(false);
    if (readFromIt) setRead({ value: readFromIt, from: 'back' });
    else setRead((r) => (r?.from === 'back' ? null : r));
    // A photo file: look for the barcode in it.
    if (readBarcode && image && 'file' in image && image.file.type.startsWith('image/')) {
      const version = backVersion.current;
      setReadingFile(true);
      void (async () => {
        const pixels = await imageFileToPixels(image.file);
        const found = pixels ? await readLicenceImage(pixels, parseLicenceBarcode) : null;
        if (version !== backVersion.current) return;
        setReadingFile(false);
        if (found) setRead({ value: found, from: 'back' });
      })();
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !isSubmitting && onOpenChange(v)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <SidePicker side="front" value={front} onChange={setFront} disabled={isSubmitting} />
          <SidePicker side="back" value={back} onChange={changeBack} disabled={isSubmitting} readBarcode={readBarcode} />
        </div>
        {readBarcode && (
          <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm" role="status" aria-live="polite">
            {readingFile ? (
              <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Reading the barcode on the back…</p>
            ) : read ? (
              <>
                <p className="flex flex-wrap items-center gap-x-2">
                  <CheckCircle2 className="h-4 w-4 text-green-600" aria-hidden="true" />
                  <span>
                    Barcode read: <span className="font-medium">{readName(read.value)}</span>
                    {read.value.birthDate ? `, born ${formatPlainDate(read.value.birthDate)}` : ''}
                    {' \u2014 '}{licenceDescription(read.value)}
                    {read.value.idLast4 ? `, ending ${read.value.idLast4}` : ''}, expires {formatPlainDate(read.value.expiresOn)}.
                  </span>
                  <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setRead(null)} disabled={isSubmitting}>
                    Clear
                  </Button>
                </p>
                <p className="text-xs text-muted-foreground">The name and birth date are checked against the record when you save.</p>
                {licenceExpired(read.value, toLocalDateInput()) && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">This license has expired: ask for a current ID.</p>
                )}
              </>
            ) : (
              <p className="text-muted-foreground">
                For a driver&rsquo;s license or state ID, add the back and its barcode is read by itself, or{' '}
                <Button type="button" variant="link" size="sm" className="h-auto p-0 align-baseline" onClick={() => setScanner((v) => !v)} disabled={isSubmitting}>
                  {scanner ? 'hide the handheld scanner' : 'use a handheld scanner'}
                </Button>.
              </p>
            )}
            {scanner && !read && (
              <HandheldScanBox parse={parseLicenceBarcode} onRead={(value) => { setRead({ value, from: 'scanner' }); setScanner(false); }} />
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={() => front && onSubmit(front, back, readBarcode ? read?.value ?? null : null)} disabled={!front || readingFile} loading={isSubmitting}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SidePicker({
  side, value, onChange, disabled, readBarcode = false,
}: {
  side: CardSide;
  value: CardImage | null;
  /** `read`: the licence barcode the camera found in this picture, when it was asked to look. */
  onChange: (image: CardImage | null, read?: LicenceRead | null) => void;
  disabled?: boolean;
  /** Look for a licence barcode while the camera is on (the back of an ID). */
  readBarcode?: boolean;
}) {
  const found = useRef<LicenceRead | null>(null);
  const [foundDetail, setFoundDetail] = useState<string | null>(null);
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
          onFrame={readBarcode ? async (frame) => {
            const read = await readLicenceFrame(frame);
            if (!read) return false;
            found.current = read;
            setFoundDetail(`${readName(read)}${read.birthDate ? ` \u00b7 born ${formatPlainDate(read.birthDate)}` : ''} \u00b7 ${licenceDescription(read)}, expires ${formatPlainDate(read.expiresOn)}`);
            return true;
          } : undefined}
          foundDetail={foundDetail}
          foundPauseMs={900}
          hint={readBarcode ? 'A license\u2019s barcode is read, and the photo taken, once it is inside the frame.' : undefined}
          onCapture={(dataUrl) => { onChange({ dataUrl }, found.current); found.current = null; setFoundDetail(null); setCamera(false); }}
          onCancel={() => { found.current = null; setFoundDetail(null); setCamera(false); }}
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
