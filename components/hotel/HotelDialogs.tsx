'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { SignaturePad } from './SignaturePad';
import { CardFields, VehicleFields } from './HotelFields';
import {
  emptyCardDraft, emptyVehicleDraft, holdSentence, toCard, toVehicle,
  type CardDraft, type IncidentalsCard, type Vehicle, type VehicleDraft,
} from '@/constants/hotel-checkin';
import type { HotelSettings } from '@/services/hotel-checkin.service';

function draftOf(vehicle?: Vehicle | null): VehicleDraft {
  if (!vehicle) return emptyVehicleDraft();
  return { hasVehicle: vehicle.hasVehicle, make: vehicle.make ?? '', model: vehicle.model ?? '', plate: vehicle.plate ?? '' };
}

function cardDraftFilled(draft: CardDraft): boolean {
  return !!(draft.brand || draft.last4.trim() || draft.reference.trim());
}

/** The card the desk took on its terminal, for this stay. */
export function RecordCardDialog({
  open, onOpenChange, defaultHold, currency, isSubmitting, onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultHold: number | null;
  currency: string;
  isSubmitting?: boolean;
  onSubmit: (card: IncidentalsCard) => void;
}) {
  const [draft, setDraft] = useState<CardDraft>(() => emptyCardDraft(defaultHold));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setDraft(emptyCardDraft(defaultHold)); setError(null); }
  }, [open, defaultHold]);

  function submit() {
    const { card, problem } = toCard(draft);
    if (!card) { setError(problem ?? 'Check the card details.'); return; }
    setError(null);
    onSubmit(card);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !isSubmitting && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Record the card for incidentals</DialogTitle>
          <DialogDescription>
            Swipe, insert or tap the guest&rsquo;s card on your terminal and place the hold there. Then record the brand,
            the last 4 digits and the approval code from the receipt.
          </DialogDescription>
        </DialogHeader>
        <CardFields idPrefix="record-card" draft={draft} onChange={(d) => { setError(null); setDraft(d); }} currency={currency} disabled={isSubmitting} />
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={submit} loading={isSubmitting}>Save card</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Correct the car on a stay's registration. */
export function VehicleDialog({
  open, onOpenChange, vehicle, isSubmitting, onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicle?: Vehicle | null;
  isSubmitting?: boolean;
  onSubmit: (vehicle: Vehicle) => void;
}) {
  const [draft, setDraft] = useState<VehicleDraft>(() => draftOf(vehicle));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setDraft(draftOf(vehicle)); setError(null); }
  }, [open, vehicle]);

  function submit() {
    const { vehicle: cleaned, problem } = toVehicle(draft);
    if (!cleaned) { setError(problem ?? 'Check the car details.'); return; }
    setError(null);
    onSubmit(cleaned);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !isSubmitting && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Guest&rsquo;s car</DialogTitle>
          <DialogDescription>The make, model and license plate, for parking. Changes this stay&rsquo;s registration.</DialogDescription>
        </DialogHeader>
        <VehicleFields idPrefix="edit-car" draft={draft} onChange={(d) => { setError(null); setDraft(d); }} disabled={isSubmitting} />
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={submit} loading={isSubmitting}>Save car</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface DeskRegistration {
  vehicle?: Vehicle;
  incidentalsAgreed?: boolean;
  signatureDataUrl?: string;
  terms: string;
  incidentalsHold: number | null;
  card?: IncidentalsCard;
}

/**
 * A stay's registration at the desk, for a guest who did not use the kiosk: the car, agreement to
 * the incidentals hold, the guest's signature (hand them the screen, or a signature pad), and the
 * card once it has been taken on the terminal. It joins the guest's booking today.
 */
export function RegistrationDialog({
  open, onOpenChange, personName, settings, money, currency, isSubmitting, onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personName: string;
  settings: HotelSettings;
  money: (n: number) => string;
  currency: string;
  isSubmitting?: boolean;
  onSubmit: (input: DeskRegistration) => void;
}) {
  const [vehicle, setVehicle] = useState<VehicleDraft>(emptyVehicleDraft);
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const [card, setCard] = useState<CardDraft>(() => emptyCardDraft(settings.incidentalsHold));
  const [padKey, setPadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setVehicle(emptyVehicleDraft());
    setAgreed(false);
    setSignature(null);
    setCard(emptyCardDraft(settings.incidentalsHold));
    setPadKey((k) => k + 1); // a fresh, empty signature box
    setError(null);
  }, [open, settings.incidentalsHold]);

  function submit() {
    const out: DeskRegistration = { terms: settings.terms, incidentalsHold: settings.incidentalsHold };
    if (vehicle.hasVehicle !== null) {
      const { vehicle: v, problem } = toVehicle(vehicle);
      if (!v) { setError(problem ?? 'Check the car details.'); return; }
      out.vehicle = v;
    } else if (settings.requireVehicle) {
      setError('Say whether the guest brought a car.'); return;
    }
    if (agreed) out.incidentalsAgreed = true;
    else if (settings.requireCard) { setError('The guest needs to agree to the incidentals hold.'); return; }
    if (signature) out.signatureDataUrl = signature;
    else if (settings.requireSignature) { setError('Ask the guest to sign in the box.'); return; }
    if (cardDraftFilled(card)) {
      const { card: c, problem } = toCard(card);
      if (!c) { setError(problem ?? 'Check the card details.'); return; }
      out.card = c;
    }
    if (!out.vehicle && !out.incidentalsAgreed && !out.signatureDataUrl && !out.card) {
      setError('Fill in at least one part.'); return;
    }
    setError(null);
    onSubmit(out);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !isSubmitting && onOpenChange(v)}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-[720px]">
        <DialogHeader>
          <DialogTitle>Register {personName || 'the guest'} at the desk</DialogTitle>
          <DialogDescription>
            What the kiosk asks at check-in. It is saved with the guest&rsquo;s booking today; checking them in is still the
            Check in button on the Front Desk board.
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-2">
          <p className="text-sm font-semibold">Car{!settings.requireVehicle && <span className="font-normal text-muted-foreground"> (optional)</span>}</p>
          <VehicleFields idPrefix="desk-reg" draft={vehicle} onChange={(d) => { setError(null); setVehicle(d); }} disabled={isSubmitting} />
        </section>

        <section className="space-y-2 border-t pt-4">
          <p className="text-sm font-semibold">Registration card</p>
          <div className="max-h-40 overflow-y-auto rounded-md border bg-muted/30 p-3 text-sm leading-relaxed" tabIndex={0} aria-label="Registration terms">
            <p className="whitespace-pre-line">{settings.terms}</p>
            <p className="mt-2 text-muted-foreground">{holdSentence(settings.incidentalsHold, money)}</p>
          </div>
          <label className="flex items-start gap-2 text-sm" htmlFor="desk-reg-agree">
            <Checkbox id="desk-reg-agree" checked={agreed} onCheckedChange={(v) => { setError(null); setAgreed(v === true); }} disabled={isSubmitting} />
            The guest agrees to the hold on their card for incidentals.
          </label>
          <p className="text-xs text-muted-foreground">Hand the screen to the guest to sign below.</p>
          <SignaturePad key={padKey} label="Guest signature" onChange={(s) => { setError(null); setSignature(s); }} disabled={isSubmitting} />
        </section>

        <section className="space-y-2 border-t pt-4">
          <p className="text-sm font-semibold">Card taken on the terminal <span className="font-normal text-muted-foreground">(optional — or record it later)</span></p>
          <CardFields idPrefix="desk-reg-card" draft={card} onChange={(d) => { setError(null); setCard(d); }} currency={currency} disabled={isSubmitting} />
        </section>

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={submit} loading={isSubmitting}>Save registration</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
