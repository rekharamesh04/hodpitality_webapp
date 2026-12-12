'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Car, Check, CreditCard, IdCard, Loader2, PenLine, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CardCamera } from '@/components/intake/CardCamera';
import { SignaturePad } from '@/components/hotel/SignaturePad';
import { intakeService } from '@/services/intake.service';
import { hotelCheckinService, type HotelSettings, type RegistrationInput } from '@/services/hotel-checkin.service';
import {
  MAKE_MAX, MODEL_MAX, PLATE_MAX, emptyVehicleDraft, holdSentence, toVehicle,
  type HotelStep, type Vehicle, type VehicleDraft,
} from '@/constants/hotel-checkin';
import type { CardSide } from '@/constants/intake';
import { licenceDescription, licenceExpired, monthAndYear, titleCase, type LicenceRead } from '@/lib/licence-barcode';
import { preloadLicenceReader, readLicenceFrame } from '@/lib/licence-reader';
import { cn, getFriendlyErrorMessage, toLocalDateInput } from '@/lib/utils';

/** No touch for this long: the guest has walked away, so nothing they typed stays on screen. */
const IDLE_MS = 120_000;

type View =
  | { kind: 'id_intro' }
  /** The camera, looking for the barcode on the back of the licence. `attempt` restarts it. */
  | { kind: 'id_scan'; attempt: number }
  /** The barcode says this licence has expired. */
  | { kind: 'id_expired'; read: LicenceRead }
  | { kind: 'capture'; side: CardSide; front?: string }
  | { kind: 'review'; side: CardSide; image: string; front?: string }
  | { kind: 'card' }
  | { kind: 'vehicle_ask' }
  | { kind: 'vehicle_form' }
  | { kind: 'signature' }
  | { kind: 'saving'; message: string };

export type KioskHotelEnd =
  /** Everything asked was given. `registration` is the stay's car, agreement and signature, when any was asked. */
  | { kind: 'done'; registration: RegistrationInput | null }
  /** They need a person: no ID with them, would rather not agree here, or asked for help. Not checked in. */
  | { kind: 'desk'; detail: string };

/**
 * A hotel kiosk's check-in, one screen at a time, for a guest it has just recognised.
 *
 *   licence → card for incidentals → car → signature
 *
 * Only the steps the API says are needed are asked (`steps`, from GET …/intake?view=status). The
 * licence is saved as soon as it is taken; the car, the agreement and the signature are handed
 * back to be saved with the check-in itself, in one request, with the exact wording and hold the
 * guest was shown — the API refuses a signature under terms that changed meanwhile.
 *
 * The card itself is never asked for here: the guest agrees to the hold, and the desk takes the
 * card on the hotel's own terminal when they collect their key (see constants/hotel-checkin.ts).
 *
 * With the hotel's `readIdBarcode` setting (off unless it turns it on), the licence step is the camera
 * alone: it reads the barcode on the back of a US driver's license or state ID and the licence is
 * saved from it — no photos, nothing to tap. The guest sees only what is on the card in their hand
 * (first name, kind of card, month it expires); the desk sees whether the name matched the booking,
 * confirms it, and takes photos by hand if it wants them. "Skip" leaves the ID to the desk, for a
 * passport or a guest who would rather not have their barcode read. Without the setting, the guest
 * takes photos of the front and back.
 *
 * Nothing already on file is ever shown — this screen faces the lobby, and anyone can reach it by
 * typing a guest's phone number.
 */
export function KioskHotelFlow({
  personId, first, steps, settings, money, onEnd, onError,
}: {
  personId: string;
  first: string;
  steps: HotelStep[];
  settings: HotelSettings;
  money: (n: number) => string;
  onEnd: (end: KioskHotelEnd) => void;
  onError: (message: string) => void;
}) {
  const order = steps;
  // Before the first view is chosen: the licence step is the barcode camera when this is on.
  const readsBarcode = settings.readIdBarcode === true;
  const [stepIndex, setStepIndex] = useState(0);
  const [view, setView] = useState<View>(() => firstView(order[0]));
  const [vehicleDraft, setVehicleDraft] = useState<VehicleDraft>(emptyVehicleDraft);
  const [signature, setSignature] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // What the guest has given so far. A ref, so the last step reads what the one before just set.
  const collected = useRef<{ vehicle?: Vehicle; agreed?: boolean }>({});
  // What the camera read from the back of the licence; cleared whenever the camera starts again.
  const barcode = useRef<LicenceRead | null>(null);
  // Shown over the green frame the moment it reads: never the birth date, number or address.
  const [readSummary, setReadSummary] = useState<string | null>(null);
  const scansId = readsBarcode && steps.includes('id');
  // The decoder is about 1 MB: fetch it now, not once the camera is up.
  useEffect(() => {
    if (scansId) preloadLicenceReader();
  }, [scansId]);

  // ── Leaving an abandoned screen ── (as in KioskIntakeFlow: the clock must not restart on re-render)
  const onEndRef = useRef(onEnd);
  useEffect(() => { onEndRef.current = onEnd; }, [onEnd]);
  const lastTouch = useRef(Date.now());
  const touched = useCallback(() => { lastTouch.current = Date.now(); }, []);
  useEffect(() => {
    let ended = false;
    const timer = setInterval(() => {
      if (ended || Date.now() - lastTouch.current <= IDLE_MS) return;
      ended = true;
      onEndRef.current({ kind: 'desk', detail: 'This check-in timed out. Please start again, or see the front desk.' });
    }, 5_000);
    return () => clearInterval(timer);
  }, []);

  function firstView(step: HotelStep | undefined): View {
    if (step === 'id') return readsBarcode ? { kind: 'id_scan', attempt: 0 } : { kind: 'id_intro' };
    if (step === 'card') return { kind: 'card' };
    if (step === 'vehicle') return { kind: 'vehicle_ask' };
    return { kind: 'signature' };
  }

  function registration(signed?: RegistrationInput['signature']): RegistrationInput | null {
    const { vehicle, agreed } = collected.current;
    if (!vehicle && !agreed && !signed) return null;
    return {
      ...(vehicle ? { vehicle } : {}),
      ...(agreed ? { incidentalsAgreed: true } : {}),
      ...(signed ? { signature: signed } : {}),
      terms: settings.terms,
      incidentalsHold: settings.incidentalsHold,
    };
  }

  /** On to the next step, or done. */
  function advance(from = stepIndex) {
    setProblem(null);
    const next = from + 1;
    if (next < order.length) {
      setStepIndex(next);
      setView(firstView(order[next]));
    } else {
      onEnd({ kind: 'done', registration: registration() });
    }
  }

  /** Back one step. The licence is already saved, so it is never gone back to. */
  const previous = stepIndex > 0 && order[stepIndex - 1] !== 'id' ? stepIndex - 1 : null;
  function back() {
    if (previous === null) return;
    setProblem(null);
    // The signature box is empty when it is shown again, so what was signed in it goes too.
    setSignature(null);
    setStepIndex(previous);
    setView(order[previous] === 'vehicle' && collected.current.vehicle?.hasVehicle ? { kind: 'vehicle_form' } : firstView(order[previous]));
  }

  function saveLicence(front: string, back: string | null) {
    setView({ kind: 'saving', message: 'Saving your ID…' });
    intakeService.scanId('guest', personId, { dataUrl: front }, back ? { dataUrl: back } : null, 'kiosk')
      .then(() => advance())
      .catch((err) => onError(getFriendlyErrorMessage(err, 'We could not save that. Please see the front desk.')));
  }

  /** The barcode camera again, from the start. */
  function scanAgain() {
    barcode.current = null;
    setReadSummary(null);
    setView((v) => ({ kind: 'id_scan', attempt: v.kind === 'id_scan' ? v.attempt + 1 : Date.now() }));
  }

  /** Looks at one camera frame for the licence's barcode; true when it read it. */
  async function lookForBarcode(frame: ImageData): Promise<boolean> {
    const read = await readLicenceFrame(frame);
    if (!read) return false;
    barcode.current = read;
    setReadSummary(`${titleCase(read.firstName)} \u00b7 ${licenceDescription(read)} \u00b7 valid until ${monthAndYear(read.expiresOn)}`);
    return true;
  }

  /** The camera read the barcode and showed what it read: save it, unless the licence has expired. */
  function barcodeRead() {
    const read = barcode.current;
    if (!read) return;
    if (licenceExpired(read, toLocalDateInput())) setView({ kind: 'id_expired', read });
    else saveBarcode(read);
  }

  function saveBarcode(read: LicenceRead) {
    setView({ kind: 'saving', message: `Got it, ${titleCase(read.firstName)} \u2014 saving your license\u2026` });
    intakeService.saveIdFromBarcode('guest', personId, read, 'kiosk')
      .then(() => advance())
      .catch((err) => onError(getFriendlyErrorMessage(err, 'We could not save that. Please see the front desk.')));
  }

  async function sign() {
    if (!signature) { setProblem('Please sign in the box.'); return; }
    setView({ kind: 'saving', message: 'Saving your signature…' });
    try {
      const uploaded = await hotelCheckinService.uploadSignature(signature);
      onEnd({ kind: 'done', registration: registration(uploaded) });
    } catch (err) {
      onError(getFriendlyErrorMessage(err, 'We could not save your signature. Please see the front desk.'));
    }
  }

  const help = (
    <Button variant="link" className="text-lg text-muted-foreground"
      onClick={() => onEnd({ kind: 'desk', detail: 'A member of staff will help you check in.' })}>
      I need help — see the front desk
    </Button>
  );
  const big = 'h-16 text-xl';
  const hold = holdSentence(settings.incidentalsHold, money);
  const asksSignature = order.includes('signature');
  const termsBox = (
    <div className="max-h-56 w-full overflow-y-auto rounded-2xl border bg-muted/30 p-5 text-left text-lg leading-relaxed" tabIndex={0}
      aria-label="Registration terms">
      <p className="whitespace-pre-line">{settings.terms}</p>
      {collected.current.agreed && <p className="mt-3 text-muted-foreground">{hold}</p>}
    </div>
  );

  return (
    <div className="flex w-full max-w-2xl flex-col items-center gap-6" onPointerDown={touched} onKeyDown={touched} onInput={touched}>
      {view.kind === 'id_intro' && (
        <>
          <IdCard className="h-14 w-14 text-primary" aria-hidden="true" />
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">{first}, please scan your driver&rsquo;s license</h1>
            <p className="mt-3 text-xl text-muted-foreground">
              Or a passport or other photo ID. We keep a copy on your record, and staff check it.
            </p>
          </div>
          <Button size="lg" className={cn(big, 'w-full')} onClick={() => setView({ kind: 'capture', side: 'front' })}>
            <IdCard className="mr-3 h-6 w-6" /> Scan my ID
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')}
            onClick={() => onEnd({ kind: 'desk', detail: 'No ID with you? The front desk will help you check in.' })}>
            I don&rsquo;t have my ID with me
          </Button>
        </>
      )}

      {view.kind === 'id_scan' && (
        <>
          <div className="text-center">
            <h1 className="text-3xl font-bold tracking-tight">{first}, hold the back of your driver&rsquo;s license up to the camera</h1>
            <p className="mt-2 text-lg text-muted-foreground">
              Or your state ID card. Keep the barcode inside the frame &mdash; it is read by itself, no need to touch anything.
            </p>
          </div>
          <CardCamera
            key={`id-scan-${view.attempt}`}
            large
            facing="user"
            manualCapture={false}
            onFrame={lookForBarcode}
            hint="Looking for the barcode… Hold the card flat and still, a little closer if it is not read."
            foundLabel="Barcode read"
            foundDetail={readSummary}
            foundPauseMs={1400}
            onCapture={barcodeRead}
            cancelLabel="Skip — I'll show my ID at the front desk"
            // A passport, or a guest who would rather not have the barcode read: the desk checks the ID.
            onCancel={() => advance()}
          />
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')}
            onClick={() => onEnd({ kind: 'desk', detail: 'No ID with you? The front desk will help you check in.' })}>
            I don&rsquo;t have my ID with me
          </Button>
        </>
      )}

      {view.kind === 'id_expired' && (
        <>
          <AlertTriangle className="h-14 w-14 text-amber-600" aria-hidden="true" />
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">This license has expired</h1>
            <p className="mt-3 text-xl text-muted-foreground">
              Please show a valid photo ID at the front desk. You can scan a different license now, or carry on and the desk will help.
            </p>
          </div>
          <Button size="lg" className={cn(big, 'w-full')} onClick={scanAgain}>
            <IdCard className="mr-3 h-6 w-6" /> Scan a different license
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')} onClick={() => saveBarcode(view.read)}>
            Carry on
          </Button>
        </>
      )}

      {view.kind === 'capture' && (
        <>
          <div className="text-center">
            <h1 className="text-3xl font-bold tracking-tight">{view.side === 'front' ? 'Front of your ID' : 'Now the back of your ID'}</h1>
            <p className="mt-2 text-lg text-muted-foreground">Hold it inside the frame, flat and still, so the writing is clear.</p>
          </div>
          <CardCamera
            large
            facing="user"
            captureLabel="Take photo"
            cancelLabel={view.side === 'back' ? 'Nothing on the back — skip' : 'Back'}
            onCapture={(image) => setView({ kind: 'review', side: view.side, image, front: view.front })}
            onCancel={() => {
              if (view.side === 'back' && view.front) saveLicence(view.front, null);
              else setView({ kind: 'id_intro' });
            }}
          />
        </>
      )}

      {view.kind === 'review' && (
        <>
          <h1 className="text-center text-3xl font-bold tracking-tight">Can you read the writing clearly?</h1>
          {/* eslint-disable-next-line @next/next/no-img-element -- the photo just taken, held in memory */}
          <img src={view.image} alt={`Photo of the ${view.side} of your ID`}
            className="aspect-[4/3] w-full rounded-3xl border-4 border-primary/30 bg-black object-contain" />
          <div className="grid w-full gap-3 sm:grid-cols-2">
            <Button size="lg" className={big} onClick={() => {
              if (view.side === 'front') setView({ kind: 'capture', side: 'back', front: view.image });
              else saveLicence(view.front!, view.image);
            }}>
              <Check className="mr-3 h-6 w-6" /> Use this photo
            </Button>
            <Button size="lg" variant="secondary" className={big}
              onClick={() => setView({ kind: 'capture', side: view.side, front: view.front })}>
              <RotateCcw className="mr-3 h-6 w-6" /> Retake
            </Button>
          </div>
        </>
      )}

      {view.kind === 'card' && (
        <>
          <CreditCard className="h-14 w-14 text-primary" aria-hidden="true" />
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">Card for incidentals</h1>
            <p className="mt-3 text-xl text-muted-foreground">{hold}</p>
            <p className="mt-3 text-lg text-muted-foreground">
              Please have a credit or debit card ready: the front desk takes it when you collect your key.
              We never ask for your card number on this screen.
            </p>
          </div>
          {!asksSignature && termsBox}
          <Button size="lg" className={cn(big, 'w-full')} onClick={() => { collected.current.agreed = true; advance(); }}>
            <Check className="mr-3 h-6 w-6" /> I agree
          </Button>
          {previous !== null && (
            <Button size="lg" variant="secondary" className={cn(big, 'w-full')} onClick={back}>
              <ArrowLeft className="mr-3 h-6 w-6" /> Back
            </Button>
          )}
          <Button variant="link" className="text-lg text-muted-foreground"
            onClick={() => onEnd({ kind: 'desk', detail: 'The front desk will help you with payment and check you in.' })}>
            I&rsquo;d rather talk to the front desk
          </Button>
        </>
      )}

      {view.kind === 'vehicle_ask' && (
        <>
          <Car className="h-14 w-14 text-primary" aria-hidden="true" />
          <h1 className="text-center text-4xl font-bold tracking-tight">Did you bring a car?</h1>
          <div className="grid w-full gap-3 sm:grid-cols-2">
            <Button size="lg" className={big} onClick={() => { setVehicleDraft((d) => ({ ...d, hasVehicle: true })); setView({ kind: 'vehicle_form' }); }}>
              <Car className="mr-3 h-6 w-6" /> Yes
            </Button>
            <Button size="lg" variant="secondary" className={big}
              onClick={() => { setVehicleDraft((d) => ({ ...d, hasVehicle: false })); collected.current.vehicle = { hasVehicle: false }; advance(); }}>
              No car
            </Button>
          </div>
          {previous !== null && (
            <Button size="lg" variant="ghost" className="text-lg" onClick={back}>
              <ArrowLeft className="mr-2 h-5 w-5" /> Back
            </Button>
          )}
          {help}
        </>
      )}

      {view.kind === 'vehicle_form' && (
        <>
          <Car className="h-14 w-14 text-primary" aria-hidden="true" />
          <h1 className="text-center text-4xl font-bold tracking-tight">Your car</h1>
          <div className="w-full space-y-4 text-left">
            <KioskField label="Make" hint="for example Toyota" value={vehicleDraft.make} maxLength={MAKE_MAX} autoFocus
              onChange={(make) => { setProblem(null); setVehicleDraft((d) => ({ ...d, make })); }} />
            <KioskField label="Model" hint="for example Camry" value={vehicleDraft.model} maxLength={MODEL_MAX}
              onChange={(model) => { setProblem(null); setVehicleDraft((d) => ({ ...d, model })); }} />
            <KioskField label="License plate" hint="for example ABC 1234" value={vehicleDraft.plate} maxLength={PLATE_MAX} plate
              onChange={(plate) => { setProblem(null); setVehicleDraft((d) => ({ ...d, plate })); }} />
          </div>
          {problem && <p className="text-lg font-medium text-destructive" role="alert">{problem}</p>}
          <div className="grid w-full gap-3 sm:grid-cols-2">
            <Button size="lg" variant="secondary" className={big} onClick={() => { setProblem(null); setView({ kind: 'vehicle_ask' }); }}>
              <ArrowLeft className="mr-3 h-6 w-6" /> Back
            </Button>
            <Button size="lg" className={big} onClick={() => {
              const { vehicle, problem: p } = toVehicle({ ...vehicleDraft, hasVehicle: true });
              if (!vehicle) { setProblem(p ?? 'Please check the car details.'); return; }
              collected.current.vehicle = vehicle;
              advance();
            }}>
              Next
            </Button>
          </div>
        </>
      )}

      {view.kind === 'signature' && (
        <>
          <PenLine className="h-12 w-12 text-primary" aria-hidden="true" />
          <h1 className="text-center text-4xl font-bold tracking-tight">Please sign your registration card</h1>
          {termsBox}
          <SignaturePad large label={`${first} — sign here`} onChange={(s) => { setProblem(null); setSignature(s); }} />
          {problem && <p className="text-lg font-medium text-destructive" role="alert">{problem}</p>}
          <div className={cn('grid w-full gap-3', previous !== null && 'sm:grid-cols-2')}>
            {previous !== null && (
              <Button size="lg" variant="secondary" className={big} onClick={back}>
                <ArrowLeft className="mr-3 h-6 w-6" /> Back
              </Button>
            )}
            <Button size="lg" className={big} disabled={!signature} onClick={sign}>
              <Check className="mr-3 h-6 w-6" /> I agree and sign
            </Button>
          </div>
          {help}
        </>
      )}

      {view.kind === 'saving' && (
        <div className="flex flex-col items-center gap-6" role="status" aria-live="polite">
          <Loader2 className="h-16 w-16 animate-spin text-primary" aria-hidden="true" />
          <p className="text-2xl font-medium">{view.message}</p>
        </div>
      )}
    </div>
  );
}

function KioskField({
  label, hint, value, maxLength, onChange, autoFocus, plate,
}: {
  label: string;
  hint: string;
  value: string;
  maxLength: number;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  /** Capitals, no autocorrect: a plate is not a word. */
  plate?: boolean;
}) {
  const id = `kiosk-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-lg font-medium">{label}</label>
      <Input
        id={id}
        value={value}
        maxLength={maxLength}
        autoFocus={autoFocus}
        placeholder={hint}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        autoCapitalize={plate ? 'characters' : 'words'}
        onChange={(e) => onChange(plate ? e.target.value.toUpperCase() : e.target.value)}
        className={cn('h-16 text-2xl', plate && 'font-mono uppercase tracking-wider')}
      />
    </div>
  );
}
