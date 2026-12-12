'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertOctagon, AlertTriangle, ArrowLeft, Check, CheckCircle2, ClipboardList, CreditCard, IdCard, Loader2, RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { CardCamera } from '@/components/intake/CardCamera';
import { intakeService } from '@/services/intake.service';
import {
  DETAILS_MAX, REASON_MAX, REASON_QUESTION, URGENT_SYMPTOMS, YES_NO_QUESTIONS,
  answerProblem, reasonProblem,
  type CardSide, type IntakeStep, type QuestionnaireAnswers, type UrgentSymptom, type YesNoKey,
} from '@/constants/intake';
import { licenceDescription, licenceExpired, monthAndYear, titleCase, type LicenceRead } from '@/lib/licence-barcode';
import { preloadLicenceReader, readLicenceFrame } from '@/lib/licence-reader';
import { cn, getFriendlyErrorMessage, toLocalDateInput } from '@/lib/utils';

/** No touch for this long: the patient has walked away, so nothing they typed stays on screen. */
const IDLE_MS = 120_000;

type Doc = 'id' | 'insurance';

type View =
  | { kind: 'urgent' }
  | { kind: 'id_intro' }
  | { kind: 'insurance_ask' }
  | { kind: 'insurance_changed' }
  | { kind: 'insurance_none'; back: 'insurance_ask' | 'insurance_changed' }
  | { kind: 'capture'; doc: Doc; side: CardSide; front?: string }
  | { kind: 'review'; doc: Doc; side: CardSide; image: string; front?: string }
  /** The barcode was read: "Got it, Rahul", for the patient to say it is their card. */
  | { kind: 'id_read'; front: string; back: string; read: LicenceRead }
  /** The barcode says this ID has expired. */
  | { kind: 'id_expired'; front: string; back: string; read: LicenceRead }
  | { kind: 'saving'; message: string }
  | { kind: 'reason' }
  | { kind: 'question'; index: number };

export type KioskIntakeEnd =
  /** Everything asked was given. `answers` is the questionnaire, when it was asked. */
  | { kind: 'done'; answers: QuestionnaireAnswers | null }
  /** An urgent symptom: check them in at once, flagged, and send them to the desk. */
  | { kind: 'urgent'; answers: QuestionnaireAnswers }
  /** They need a person: no ID with them, or they asked for help. Not checked in. */
  | { kind: 'desk'; detail: string };

const DOC_WORDS: Record<Doc, { name: string; icon: typeof IdCard }> = {
  id: { name: 'photo ID', icon: IdCard },
  insurance: { name: 'insurance card', icon: CreditCard },
};

/**
 * The kiosk's check-in intake, one screen at a time, for a patient it has just recognised.
 *
 *   urgent symptoms? → ID → insurance → reason for the visit → four yes/no questions
 *
 * Only the steps the API says are needed are asked (`steps`, from GET …/intake?view=status). The
 * urgent question comes first: a patient with chest pain is sent to the desk straight away, not
 * asked to scan cards. ID and insurance are saved as soon as they are taken; the questionnaire is
 * handed back to be saved with the check-in itself.
 *
 * Nothing already on file is ever shown — this screen faces the waiting room, and anyone can reach
 * it by typing a patient's phone number.
 *
 * With `readIdBarcode` (the hospital's setting), the camera looks for the barcode on the back of a US
 * driver's license or state ID while the patient holds it up, and takes the photo itself once it has
 * read it (lib/licence-reader.ts). What it read goes to the API with the photos, which compares the
 * name and birth date with the record; staff then confirm with one click. The kiosk shows the patient
 * only what is on the card in their hand — the first name, the state and kind of card, the month it
 * expires — so they can tell it read their card. Never the birth date, the number, the address, or
 * whether it matched the record: that is for staff. A patient may say no, and then only the photos
 * are taken.
 */
export function KioskIntakeFlow({
  personId, first, steps, readIdBarcode = false, onEnd, onError,
}: {
  personId: string;
  first: string;
  steps: IntakeStep[];
  /** Read the barcode on the back of a US driver's license or state ID. */
  readIdBarcode?: boolean;
  onEnd: (end: KioskIntakeEnd) => void;
  onError: (message: string) => void;
}) {
  const asksQuestionnaire = steps.includes('questionnaire');
  // The order things are asked in. The urgent question leads, when there is a questionnaire.
  const order: IntakeStep[] = steps.filter((s) => s !== 'questionnaire');
  const [stepIndex, setStepIndex] = useState(0);
  const [view, setView] = useState<View>(() =>
    asksQuestionnaire ? { kind: 'urgent' } : firstView(order[0]));
  const [urgent, setUrgent] = useState<UrgentSymptom[]>([]);
  const [reason, setReason] = useState('');
  const [answers, setAnswers] = useState<Record<YesNoKey, { has: boolean | null; details: string }>>({
    symptoms: { has: null, details: '' },
    conditions: { has: null, details: '' },
    medications: { has: null, details: '' },
    allergies: { has: null, details: '' },
  });
  const [problem, setProblem] = useState<string | null>(null);
  // The patient asked for staff to check their ID by hand: no barcode is read.
  const [noBarcode, setNoBarcode] = useState(false);
  const scanBarcode = readIdBarcode && !noBarcode;
  // What the camera read from the back of the ID it is showing now; cleared whenever a new photo starts.
  const barcode = useRef<LicenceRead | null>(null);
  // What the camera shows over the green frame the moment it reads the barcode (the same, safe, words
  // as the "Got it" screen: never the birth date, number or address).
  const [readSummary, setReadSummary] = useState<string | null>(null);

  // ── Leaving an abandoned screen ──
  // The parent hands a new onEnd each render; the clock must not restart with it, or a screen that
  // re-renders often would never time out.
  const onEndRef = useRef(onEnd);
  useEffect(() => { onEndRef.current = onEnd; }, [onEnd]);
  const lastTouch = useRef(Date.now());
  const touched = useCallback(() => { lastTouch.current = Date.now(); }, []);
  useEffect(() => {
    let ended = false;
    const timer = setInterval(() => {
      if (ended || Date.now() - lastTouch.current <= IDLE_MS) return;
      ended = true;
      onEndRef.current({ kind: 'desk', detail: 'This check-in timed out. Please start again, or see the reception desk.' });
    }, 5_000);
    return () => clearInterval(timer);
  }, []);

  // The decoder is about 1 MB: fetch it while the patient reads the ID screen, not once the camera is up.
  useEffect(() => {
    if (scanBarcode && view.kind === 'id_intro') preloadLicenceReader();
  }, [scanBarcode, view.kind]);

  /** A new photo: nothing read yet. */
  function toCapture(doc: Doc, side: CardSide, front?: string) {
    barcode.current = null;
    setReadSummary(null);
    setView({ kind: 'capture', doc, side, front });
  }

  /** Looks at one camera frame for the licence's barcode; true takes that frame as the photo. */
  async function lookForBarcode(frame: ImageData): Promise<boolean> {
    const read = await readLicenceFrame(frame);
    if (!read) return false;
    barcode.current = read;
    setReadSummary(`${titleCase(read.firstName)} \u00b7 ${licenceDescription(read)} \u00b7 valid until ${monthAndYear(read.expiresOn)}`);
    return true;
  }

  /** The back of the ID was taken: by the camera, once it read the barcode, or by the patient. */
  function backTaken(doc: Doc, front: string, image: string) {
    const read = doc === 'id' ? barcode.current : null;
    if (!read) {
      setView({ kind: 'review', doc, side: 'back', image, front });
    } else if (licenceExpired(read, toLocalDateInput())) {
      setView({ kind: 'id_expired', front, back: image, read });
    } else {
      // A barcode that reads is a sharp photo: no need to ask whether the writing is clear, only
      // whether it is their card.
      setView({ kind: 'id_read', front, back: image, read });
    }
  }

  function firstView(step: IntakeStep | undefined): View {
    if (step === 'id') return { kind: 'id_intro' };
    if (step === 'insurance') return { kind: 'insurance_ask' };
    if (step === 'insurance_confirm') return { kind: 'insurance_changed' };
    return { kind: 'reason' };
  }

  /** On to the next card step, then the questionnaire, then done. */
  function advance(from = stepIndex) {
    setProblem(null);
    const next = from + 1;
    if (next < order.length) {
      setStepIndex(next);
      setView(firstView(order[next]));
    } else if (asksQuestionnaire) {
      setStepIndex(next);
      setView({ kind: 'reason' });
    } else {
      onEnd({ kind: 'done', answers: null });
    }
  }

  function startCards() {
    setStepIndex(0);
    if (order.length) setView(firstView(order[0]));
    else setView({ kind: 'reason' });
  }

  async function save(work: () => Promise<unknown>, message: string) {
    setView({ kind: 'saving', message });
    try {
      await work();
      advance();
    } catch (err) {
      onError(getFriendlyErrorMessage(err, 'We could not save that. Please see the reception desk.'));
    }
  }

  function saveCard(doc: Doc, front: string, back: string | null, read: LicenceRead | null = null) {
    const frontImage = { dataUrl: front };
    const backImage = back ? { dataUrl: back } : null;
    void save(
      () => doc === 'id'
        ? intakeService.scanId('guest', personId, frontImage, backImage, 'kiosk', read)
        : intakeService.scanInsuranceCard('guest', personId, frontImage, backImage, 'kiosk'),
      `Saving your ${DOC_WORDS[doc].name}…`,
    );
  }

  function finishQuestionnaire() {
    const out: QuestionnaireAnswers = { reason: reason.trim(), urgent };
    for (const q of YES_NO_QUESTIONS) {
      const a = answers[q.key];
      out[q.key] = a.has ? { has: true, details: a.details.trim() } : { has: false };
    }
    onEnd({ kind: 'done', answers: out });
  }

  const help = (
    <Button variant="link" className="text-lg text-muted-foreground"
      onClick={() => onEnd({ kind: 'desk', detail: 'A member of staff will help you check in.' })}>
      I need help — see the reception desk
    </Button>
  );

  const big = 'h-16 text-xl';

  return (
    <div className="flex w-full max-w-2xl flex-col items-center gap-6" onPointerDown={touched} onKeyDown={touched} onInput={touched}>
      {view.kind === 'urgent' && (
        <>
          <AlertOctagon className="h-14 w-14 text-red-600" aria-hidden="true" />
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">{first}, do you have any of these right now?</h1>
            <p className="mt-2 text-xl text-muted-foreground">Tap any that apply.</p>
          </div>
          <div className="grid w-full gap-3 sm:grid-cols-2">
            {URGENT_SYMPTOMS.map((u) => {
              const on = urgent.includes(u.value);
              return (
                <button key={u.value} type="button" aria-pressed={on}
                  onClick={() => setUrgent((list) => on ? list.filter((x) => x !== u.value) : [...list, u.value])}
                  className={cn(
                    'flex min-h-20 items-center gap-3 rounded-2xl border-2 p-4 text-left text-lg font-medium transition-colors',
                    on ? 'border-red-500 bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-200' : 'border-border bg-card hover:bg-muted',
                  )}>
                  <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2', on ? 'border-red-500 bg-red-500 text-white' : 'border-muted-foreground/40')}>
                    {on && <Check className="h-5 w-5" aria-hidden="true" />}
                  </span>
                  {u.label}
                </button>
              );
            })}
          </div>
          {urgent.length ? (
            <Button size="lg" variant="destructive" className={cn(big, 'w-full')}
              onClick={() => onEnd({ kind: 'urgent', answers: { urgent } })}>
              Continue — get help now
            </Button>
          ) : (
            <Button size="lg" className={cn(big, 'w-full')} onClick={startCards}>None of these</Button>
          )}
          {help}
        </>
      )}

      {view.kind === 'id_intro' && (
        <>
          <IdCard className="h-14 w-14 text-primary" aria-hidden="true" />
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">Please scan a photo ID</h1>
            <p className="mt-3 text-xl text-muted-foreground">
              A driver&rsquo;s license, state ID card, passport or military ID. We keep a copy on your record, and staff check it.
            </p>
            {readIdBarcode && (
              <p className="mt-3 text-lg text-muted-foreground">
                {noBarcode
                  ? 'We will only take photos. Staff will check your ID by hand.'
                  : 'On a driver’s license or state ID, we read the barcode on the back so staff don’t have to type it in.'}
              </p>
            )}
          </div>
          <Button size="lg" className={cn(big, 'w-full')} onClick={() => toCapture('id', 'front')}>
            <IdCard className="mr-3 h-6 w-6" /> Scan my ID
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')}
            onClick={() => onEnd({ kind: 'desk', detail: 'No ID with you? The reception desk will help you check in.' })}>
            I don&rsquo;t have my ID with me
          </Button>
          {readIdBarcode && !noBarcode && (
            <Button variant="link" className="text-lg text-muted-foreground" onClick={() => setNoBarcode(true)}>
              Don&rsquo;t read my barcode — staff will check my ID
            </Button>
          )}
        </>
      )}

      {view.kind === 'insurance_ask' && (
        <>
          <CreditCard className="h-14 w-14 text-primary" aria-hidden="true" />
          <h1 className="text-center text-4xl font-bold tracking-tight">Do you have health insurance?</h1>
          <Button size="lg" className={cn(big, 'w-full')} onClick={() => toCapture('insurance', 'front')}>
            <CreditCard className="mr-3 h-6 w-6" /> Yes — scan my insurance card
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')} onClick={() => setView({ kind: 'insurance_none', back: 'insurance_ask' })}>
            I do not have insurance
          </Button>
          <Button variant="link" className="text-lg"
            onClick={() => onEnd({ kind: 'desk', detail: 'Have insurance but not the card? The reception desk can take your details.' })}>
            I have insurance but not my card
          </Button>
        </>
      )}

      {view.kind === 'insurance_changed' && (
        <>
          <CreditCard className="h-14 w-14 text-primary" aria-hidden="true" />
          <h1 className="text-center text-4xl font-bold tracking-tight">Has your insurance changed since your last visit?</h1>
          <Button size="lg" className={cn(big, 'w-full')}
            onClick={() => save(() => intakeService.setInsurance('guest', personId, 'unchanged', 'kiosk'), 'Saving…')}>
            No, it&rsquo;s the same
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')} onClick={() => toCapture('insurance', 'front')}>
            Yes — scan my new card
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')} onClick={() => setView({ kind: 'insurance_none', back: 'insurance_changed' })}>
            I no longer have insurance
          </Button>
        </>
      )}

      {view.kind === 'insurance_none' && (
        <>
          <CreditCard className="h-14 w-14 text-primary" aria-hidden="true" />
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">No insurance — is that right?</h1>
            <p className="mt-3 text-xl text-muted-foreground">You will pay for your visit yourself (self-pay).</p>
          </div>
          <Button size="lg" className={cn(big, 'w-full')}
            onClick={() => save(() => intakeService.setInsurance('guest', personId, 'none', 'kiosk'), 'Saving…')}>
            Yes, I do not have insurance
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')} onClick={() => setView({ kind: view.back })}>
            <ArrowLeft className="mr-3 h-6 w-6" /> Go back
          </Button>
        </>
      )}

      {view.kind === 'capture' && (
        <>
          <div className="text-center">
            <h1 className="text-3xl font-bold tracking-tight">
              {view.side === 'front' ? `Front of your ${DOC_WORDS[view.doc].name}` : `Now the back of your ${DOC_WORDS[view.doc].name}`}
            </h1>
            <p className="mt-2 text-lg text-muted-foreground">Hold it inside the frame, flat and still, so the writing is clear.</p>
          </div>
          <CardCamera
            key={`${view.doc}-${view.side}`}
            large
            facing="user"
            captureLabel="Take photo"
            cancelLabel={view.side === 'back' ? 'Nothing on the back — skip' : 'Back'}
            onFrame={view.doc === 'id' && view.side === 'back' && scanBarcode ? lookForBarcode : undefined}
            hint={view.doc === 'id' && view.side === 'back' && scanBarcode
              ? 'Hold the barcode inside the frame. The photo is taken by itself once it is read.'
              : undefined}
            foundLabel="Barcode read"
            foundDetail={readSummary}
            foundPauseMs={1400}
            onCapture={(image) => {
              if (view.side === 'back' && view.front) backTaken(view.doc, view.front, image);
              else setView({ kind: 'review', doc: view.doc, side: view.side, image, front: view.front });
            }}
            onCancel={() => {
              if (view.side === 'back' && view.front) saveCard(view.doc, view.front, null);
              else if (view.doc === 'id') setView({ kind: 'id_intro' });
              else setView(firstView(order[stepIndex]));
            }}
          />
        </>
      )}

      {view.kind === 'review' && (
        <>
          <h1 className="text-center text-3xl font-bold tracking-tight">Can you read the writing clearly?</h1>
          {/* eslint-disable-next-line @next/next/no-img-element -- the photo just taken, held in memory */}
          <img src={view.image} alt={`Photo of the ${view.side} of your ${DOC_WORDS[view.doc].name}`}
            className="aspect-[4/3] w-full rounded-3xl border-4 border-primary/30 bg-black object-contain" />
          <div className="grid w-full gap-3 sm:grid-cols-2">
            <Button size="lg" className={big} onClick={() => {
              if (view.side === 'front') toCapture(view.doc, 'back', view.image);
              else saveCard(view.doc, view.front!, view.image);
            }}>
              <Check className="mr-3 h-6 w-6" /> Use this photo
            </Button>
            <Button size="lg" variant="secondary" className={big}
              onClick={() => toCapture(view.doc, view.side, view.front)}>
              <RotateCcw className="mr-3 h-6 w-6" /> Retake
            </Button>
          </div>
        </>
      )}

      {view.kind === 'id_read' && (
        <>
          <CheckCircle2 className="h-16 w-16 text-green-600" aria-hidden="true" />
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">Got it, {titleCase(view.read.firstName)}</h1>
            <p className="mt-3 text-xl text-muted-foreground">
              {licenceDescription(view.read)} &middot; valid until {monthAndYear(view.read.expiresOn)}
            </p>
          </div>
          <Button size="lg" className={cn(big, 'w-full')}
            onClick={() => saveCard('id', view.front, view.back, view.read)}>
            <Check className="mr-3 h-6 w-6" /> Yes, that&rsquo;s my ID
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')} onClick={() => toCapture('id', 'front')}>
            <RotateCcw className="mr-3 h-6 w-6" /> Not my ID &mdash; scan again
          </Button>
        </>
      )}

      {view.kind === 'id_expired' && (
        <>
          <AlertTriangle className="h-14 w-14 text-amber-600" aria-hidden="true" />
          <div className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">This ID has expired</h1>
            <p className="mt-3 text-xl text-muted-foreground">
              Please show a valid photo ID at the reception desk. You can scan a different ID now, or carry on and the desk will help.
            </p>
          </div>
          <Button size="lg" className={cn(big, 'w-full')} onClick={() => toCapture('id', 'front')}>
            <IdCard className="mr-3 h-6 w-6" /> Scan a different ID
          </Button>
          <Button size="lg" variant="secondary" className={cn(big, 'w-full')}
            onClick={() => saveCard('id', view.front, view.back, view.read)}>
            Carry on
          </Button>
        </>
      )}

      {view.kind === 'saving' && (
        <div className="flex flex-col items-center gap-6" role="status" aria-live="polite">
          <Loader2 className="h-16 w-16 animate-spin text-primary" aria-hidden="true" />
          <p className="text-2xl font-medium">{view.message}</p>
        </div>
      )}

      {view.kind === 'reason' && (
        <>
          <ClipboardList className="h-14 w-14 text-primary" aria-hidden="true" />
          <h1 className="text-center text-4xl font-bold tracking-tight">{REASON_QUESTION}</h1>
          <Textarea autoFocus rows={3} maxLength={REASON_MAX} value={reason}
            onChange={(e) => { setReason(e.target.value); setProblem(null); }}
            className="min-h-28 text-xl" placeholder="e.g. fever and cough, follow-up visit, check-up" aria-label={REASON_QUESTION} />
          {problem && <p className="text-lg font-medium text-destructive" role="alert">{problem}</p>}
          <Button size="lg" className={cn(big, 'w-full')} onClick={() => {
            const p = reasonProblem(reason);
            if (p) { setProblem(p); return; }
            setView({ kind: 'question', index: 0 });
          }}>
            Next
          </Button>
          {help}
        </>
      )}

      {view.kind === 'question' && (() => {
        const q = YES_NO_QUESTIONS[view.index];
        const answer = answers[q.key];
        const set = (patch: Partial<typeof answer>) => {
          setProblem(null);
          setAnswers((all) => ({ ...all, [q.key]: { ...all[q.key], ...patch } }));
        };
        const next = () => {
          const p = answerProblem(answer);
          if (p) { setProblem(p); return; }
          if (view.index + 1 < YES_NO_QUESTIONS.length) setView({ kind: 'question', index: view.index + 1 });
          else finishQuestionnaire();
        };
        return (
          <>
            <p className="text-lg text-muted-foreground">Question {view.index + 1} of {YES_NO_QUESTIONS.length}</p>
            <h1 className="text-center text-4xl font-bold tracking-tight">{q.question}</h1>
            <div className="grid w-full grid-cols-2 gap-3">
              {([['Yes', true], ['No', false]] as const).map(([label, value]) => (
                <button key={label} type="button" aria-pressed={answer.has === value} onClick={() => set({ has: value })}
                  className={cn(
                    'h-20 rounded-2xl border-2 text-2xl font-semibold transition-colors',
                    answer.has === value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted',
                  )}>
                  {label}
                </button>
              ))}
            </div>
            {answer.has && (
              <div className="w-full space-y-2">
                <p className="text-xl font-medium">{q.detailsLabel}</p>
                <Textarea autoFocus rows={3} maxLength={DETAILS_MAX} value={answer.details} placeholder={q.placeholder}
                  onChange={(e) => set({ details: e.target.value })} className="min-h-24 text-xl" aria-label={q.detailsLabel} />
              </div>
            )}
            {problem && <p className="text-lg font-medium text-destructive" role="alert">{problem}</p>}
            <div className="grid w-full gap-3 sm:grid-cols-2">
              <Button size="lg" variant="secondary" className={big}
                onClick={() => { setProblem(null); setView(view.index === 0 ? { kind: 'reason' } : { kind: 'question', index: view.index - 1 }); }}>
                <ArrowLeft className="mr-3 h-6 w-6" /> Back
              </Button>
              <Button size="lg" className={big} onClick={next}>
                {view.index + 1 < YES_NO_QUESTIONS.length ? 'Next' : 'Finish and check in'}
              </Button>
            </div>
          </>
        );
      })()}
    </div>
  );
}
