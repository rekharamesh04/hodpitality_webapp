'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, ImageUp, Loader2, ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { CardCamera } from './CardCamera';
import { HandheldScanBox } from './HandheldScanBox';
import { parseLicenceDetails, type LicenceDetails } from '@/lib/licence-barcode';
import { imageFileToPixels, preloadLicenceReader, readLicenceFrame, readLicenceImage } from '@/lib/licence-reader';

type Mode = 'scanner' | 'camera' | 'photo';

const MODES: { mode: Mode; label: string; icon: typeof Camera }[] = [
  { mode: 'scanner', label: 'Handheld scanner', icon: ScanLine },
  { mode: 'camera', label: 'This computer’s camera', icon: Camera },
  { mode: 'photo', label: 'A photo', icon: ImageUp },
];

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

/**
 * "Scan driver's license" in the desk's patient form: reads the barcode on the back of a US licence or
 * state ID and hands back the name, birth date and address, for the form to fill in. Nothing is saved
 * here, and nothing leaves the browser: staff check the filled-in form and save it themselves.
 *
 * A handheld 2D scanner is the reliable way; a webcam often cannot focus close enough to read the small
 * barcode, so a photo (from a phone, say) is offered as well.
 */
export function LicenceScanDialog({
  open, onOpenChange, onRead,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRead: (details: LicenceDetails) => void;
}) {
  const [mode, setMode] = useState<Mode>('scanner');
  const [photoState, setPhotoState] = useState<{ busy: boolean; problem: string | null }>({ busy: false, problem: null });
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRead = useRef<LicenceDetails | null>(null);

  useEffect(() => {
    if (open) { setMode('scanner'); setPhotoState({ busy: false, problem: null }); cameraRead.current = null; }
  }, [open]);
  useEffect(() => {
    if (open && mode !== 'scanner') preloadLicenceReader();
  }, [open, mode]);

  function done(details: LicenceDetails) {
    onRead(details);
    onOpenChange(false);
  }

  async function readPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoState({ busy: true, problem: null });
    const pixels = await imageFileToPixels(file);
    const details = pixels ? await readLicenceImage(pixels, parseLicenceDetails) : null;
    if (details) { setPhotoState({ busy: false, problem: null }); done(details); return; }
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
          <DialogTitle>Scan driver&rsquo;s license</DialogTitle>
          <DialogDescription>
            Reads the barcode on the back of a US driver&rsquo;s license or state ID and fills in the name, date of birth
            and address. Check them before saving.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="How to read the license">
          {MODES.map(({ mode: m, label, icon: Icon }) => (
            <Button key={m} type="button" role="tab" aria-selected={mode === m} size="sm"
              variant={mode === m ? 'default' : 'outline'} className="h-auto whitespace-normal py-2"
              onClick={() => setMode(m)}>
              <Icon className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" /> {label}
            </Button>
          ))}
        </div>

        {mode === 'scanner' && <HandheldScanBox parse={parseLicenceDetails} onRead={done} />}

        {mode === 'camera' && (
          <CardCamera
            facing="user"
            hint="Hold the back of the license up to the camera, barcode inside the frame. Webcams that cannot focus up close may not read it: a handheld scanner or a photo is more reliable."
            onFrame={async (frame) => {
              const details = await readLicenceFrame(frame, parseLicenceDetails);
              if (!details) return false;
              cameraRead.current = details;
              return true;
            }}
            onCapture={() => { if (cameraRead.current) done(cameraRead.current); }}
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

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
