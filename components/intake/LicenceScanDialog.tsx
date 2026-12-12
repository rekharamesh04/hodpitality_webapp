'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, ImageUp, Loader2, RotateCcw, ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { CardCamera } from './CardCamera';
import { HandheldScanBox } from './HandheldScanBox';
import { formatPlainDate } from '@/constants/intake';
import { licenceDescription, licenceExpired, parseLicenceDetails, type LicenceDetails } from '@/lib/licence-barcode';
import { imageFileToPixels, preloadLicenceReader, readLicenceFrame, readLicenceImage } from '@/lib/licence-reader';
import { toLocalDateInput } from '@/lib/utils';

type Mode = 'scanner' | 'camera' | 'photo';

const MODES: { mode: Mode; label: string; icon: typeof Camera }[] = [
  { mode: 'scanner', label: 'Handheld scanner', icon: ScanLine },
  { mode: 'camera', label: 'This computer’s camera', icon: Camera },
  { mode: 'photo', label: 'A photo', icon: ImageUp },
];

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

/**
 * "Scan driver's license" in the desk's patient form: reads the barcode on the back of a US licence or
 * state ID, shows staff everything it read the moment it reads it, and — on "Use these details" —
 * hands back the name, birth date and address for the form to fill in. Nothing is saved here, and
 * nothing leaves the browser: staff check the filled-in form and save it themselves.
 *
 * A handheld 2D scanner is the reliable way; a webcam often cannot focus close enough to read the small
 * barcode, so a photo (from a phone, say) is offered as well.
 */
export function LicenceScanDialog({
  open, onOpenChange, onRead,
  title = 'Scan driver\u2019s license',
  description = 'Reads the barcode on the back of a US driver\u2019s license or state ID and fills in the name, date of birth and address. Check them before saving.',
  useLabel = 'Use these details',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What was read, once staff press `useLabel`. A promise keeps the dialog open until it settles; it closes if it succeeds. */
  onRead: (details: LicenceDetails) => void | Promise<unknown>;
  title?: string;
  description?: string;
  useLabel?: string;
}) {
  const [mode, setMode] = useState<Mode>('scanner');
  const [photoState, setPhotoState] = useState<{ busy: boolean; problem: string | null }>({ busy: false, problem: null });
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRead = useRef<LicenceDetails | null>(null);
  // What was read, shown for staff to check before it goes into the form.
  const [preview, setPreview] = useState<LicenceDetails | null>(null);
  // On the camera's green frame, the moment it reads.
  const [cameraDetail, setCameraDetail] = useState<string | null>(null);
  // A new number restarts the camera for "Scan again".
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (open) {
      setMode('scanner'); setPhotoState({ busy: false, problem: null }); cameraRead.current = null;
      setPreview(null); setCameraDetail(null);
    }
  }, [open]);
  useEffect(() => {
    if (open && mode !== 'scanner') preloadLicenceReader();
  }, [open, mode]);

  function scanAgain() {
    setPreview(null);
    setCameraDetail(null);
    cameraRead.current = null;
    setPhotoState({ busy: false, problem: null });
    setAttempt((n) => n + 1);
  }

  const [using, setUsing] = useState(false);
  function use(details: LicenceDetails) {
    const done = onRead(details);
    if (!(done instanceof Promise)) { onOpenChange(false); return; }
    setUsing(true);
    // A failure is shown by the caller; the dialog stays, so staff can try again.
    done.then(() => onOpenChange(false), () => undefined).finally(() => setUsing(false));
  }

  async function readPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoState({ busy: true, problem: null });
    const pixels = await imageFileToPixels(file);
    const details = pixels ? await readLicenceImage(pixels, parseLicenceDetails) : null;
    if (details) { setPhotoState({ busy: false, problem: null }); setPreview(details); return; }
    setPhotoState({
      busy: false,
      problem: pixels
        ? 'No license barcode found in that photo. Take it straight on, close enough that the barcode fills most of the picture, without glare.'
        : 'That picture could not be opened here. Use a JPEG or PNG.',
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {preview ? <ReadPreview details={preview} /> : (
          <>
            <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="How to read the license">
              {MODES.map(({ mode: m, label, icon: Icon }) => (
                <Button key={m} type="button" role="tab" aria-selected={mode === m} size="sm"
                  variant={mode === m ? 'default' : 'outline'} className="h-auto whitespace-normal py-2"
                  onClick={() => setMode(m)}>
                  <Icon className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" /> {label}
                </Button>
              ))}
            </div>

            {mode === 'scanner' && <HandheldScanBox key={attempt} parse={parseLicenceDetails} onRead={setPreview} />}

            {mode === 'camera' && (
              <CardCamera
                key={attempt}
                facing="user"
                hint="Hold the back of the license up to the camera, barcode inside the frame. Webcams that cannot focus up close may not read it: a handheld scanner or a photo is more reliable."
                onFrame={async (frame) => {
                  const details = await readLicenceFrame(frame, parseLicenceDetails);
                  if (!details) return false;
                  cameraRead.current = details;
                  setCameraDetail(`${details.fullName} \u00b7 born ${details.read.birthDate ? formatPlainDate(details.read.birthDate) : '\u2014'}`);
                  return true;
                }}
                foundDetail={cameraDetail}
                foundPauseMs={900}
                onCapture={() => { if (cameraRead.current) setPreview(cameraRead.current); }}
                onCancel={() => setMode('scanner')}
                cancelLabel="Use the handheld scanner instead"
                manualCapture={false}
              />
            )}

            {mode === 'photo' && (
              <div className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-4 text-center">
                {photoState.busy ? (
                  <p className="flex items-center gap-2 text-sm" role="status"><Loader2 className="h-4 w-4 animate-spin" /> Looking for the barcode…</p>
                ) : (
                  <>
                    <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
                      <ImageUp className="mr-2 h-4 w-4" /> Choose a photo of the back
                    </Button>
                    <p className="text-xs text-muted-foreground">JPEG or PNG, the barcode sharp and filling most of the picture.</p>
                  </>
                )}
                {photoState.problem && <p className="text-xs text-destructive">{photoState.problem}</p>}
                <input ref={fileRef} type="file" accept={PHOTO_TYPES} className="hidden"
                  onChange={(e) => { void readPhoto(e.target.files?.[0]); e.target.value = ''; }} />
              </div>
            )}

          </>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          {preview && (
            <>
              <Button type="button" variant="outline" onClick={scanAgain}>
                <RotateCcw className="mr-2 h-4 w-4" /> Scan again
              </Button>
              <Button type="button" loading={using} onClick={() => use(preview)}>
                <Check className="mr-2 h-4 w-4" /> {useLabel}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Everything the barcode said that the form will use, for staff to check against the card and the person. */
function ReadPreview({ details }: { details: LicenceDetails }) {
  const { read } = details;
  const expired = licenceExpired(read, toLocalDateInput());
  const rows: [string, string][] = [
    ['Name', details.fullName],
    ['Date of birth', read.birthDate ? formatPlainDate(read.birthDate) : 'Not on the license'],
    ['Address', details.address ?? 'Not on the license: type it in the form'],
    ['License', `${licenceDescription(read)}${read.idLast4 ? `, ending ${read.idLast4}` : ''}`],
    ['Expires', formatPlainDate(read.expiresOn)],
  ];
  return (
    <div className="space-y-3 rounded-lg border border-green-600/40 bg-green-50 p-4 dark:bg-green-950/30" role="status" aria-live="polite">
      <p className="flex items-center gap-2 text-sm font-semibold text-green-800 dark:text-green-300">
        <Check className="h-4 w-4" aria-hidden="true" /> Barcode read. Check these against the license and the person.
      </p>
      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {expired && (
        <p className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" /> This license has expired. The details may be out of date.
        </p>
      )}
    </div>
  );
}
