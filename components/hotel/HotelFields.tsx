'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  CARD_BRANDS, CARD_REFERENCE_MAX, MAKE_MAX, MODEL_MAX, PLATE_MAX,
  type CardBrand, type CardDraft, type VehicleDraft,
} from '@/constants/hotel-checkin';

/** "Did the guest bring a car?" and, if so, make, model and plate. */
export function VehicleFields({
  idPrefix, draft, onChange, disabled,
}: {
  idPrefix: string;
  draft: VehicleDraft;
  onChange: (draft: VehicleDraft) => void;
  disabled?: boolean;
}) {
  const value = draft.hasVehicle === null ? '' : draft.hasVehicle ? 'car' : 'none';
  return (
    <div className="space-y-3">
      <RadioGroup
        value={value}
        onValueChange={(v) => onChange({ ...draft, hasVehicle: v === 'car' })}
        className="flex flex-wrap gap-4"
        disabled={disabled}
        aria-label="Did the guest bring a car?"
      >
        <label className="flex items-center gap-2 text-sm" htmlFor={`${idPrefix}-car`}>
          <RadioGroupItem id={`${idPrefix}-car`} value="car" /> Has a car
        </label>
        <label className="flex items-center gap-2 text-sm" htmlFor={`${idPrefix}-nocar`}>
          <RadioGroupItem id={`${idPrefix}-nocar`} value="none" /> No car
        </label>
      </RadioGroup>
      {draft.hasVehicle && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-make`}>Make</Label>
            <Input id={`${idPrefix}-make`} value={draft.make} maxLength={MAKE_MAX} placeholder="e.g. Toyota" autoComplete="off"
              onChange={(e) => onChange({ ...draft, make: e.target.value })} disabled={disabled} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-model`}>Model</Label>
            <Input id={`${idPrefix}-model`} value={draft.model} maxLength={MODEL_MAX} placeholder="e.g. Camry" autoComplete="off"
              onChange={(e) => onChange({ ...draft, model: e.target.value })} disabled={disabled} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-plate`}>License plate</Label>
            <Input id={`${idPrefix}-plate`} value={draft.plate} maxLength={PLATE_MAX} placeholder="e.g. ABC 1234" autoComplete="off"
              spellCheck={false} className="font-mono uppercase"
              onChange={(e) => onChange({ ...draft, plate: e.target.value.toUpperCase() })} disabled={disabled} />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * What the desk records after taking the card on its own terminal: brand, last 4 digits, the hold
 * and the terminal's approval code. There is deliberately no field for the card number.
 */
export function CardFields({
  idPrefix, draft, onChange, currency, disabled,
}: {
  idPrefix: string;
  draft: CardDraft;
  onChange: (draft: CardDraft) => void;
  currency: string;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-brand`}>Card brand</Label>
        <Select value={draft.brand} onValueChange={(v) => onChange({ ...draft, brand: v as CardBrand })} disabled={disabled}>
          <SelectTrigger id={`${idPrefix}-brand`}><SelectValue placeholder="Choose…" /></SelectTrigger>
          <SelectContent>
            {CARD_BRANDS.map((b) => <SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-last4`}>Last 4 digits</Label>
        <Input id={`${idPrefix}-last4`} inputMode="numeric" maxLength={4} autoComplete="off" placeholder="e.g. 4242"
          value={draft.last4} onChange={(e) => onChange({ ...draft, last4: e.target.value.replace(/\D/g, '') })} disabled={disabled} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-hold`}>Hold taken <span className="font-normal text-muted-foreground">({currency}, optional)</span></Label>
        <Input id={`${idPrefix}-hold`} type="number" min={0} step="0.01" inputMode="decimal" placeholder="e.g. 150"
          value={draft.holdAmount} onChange={(e) => onChange({ ...draft, holdAmount: e.target.value })} disabled={disabled} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-ref`}>Approval code <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input id={`${idPrefix}-ref`} maxLength={CARD_REFERENCE_MAX} autoComplete="off" placeholder="From the terminal receipt"
          value={draft.reference} onChange={(e) => onChange({ ...draft, reference: e.target.value })} disabled={disabled} />
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-2">
        Take the card on your card terminal first. Never enter the full card number, expiry date or security code here.
      </p>
    </div>
  );
}
