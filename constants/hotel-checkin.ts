/**
 * Guest check-in at a hotel: a driver's licence (or other photo ID), agreement to a hold on a card
 * for incidentals, the guest's car, and their signature on the registration card. At the end the
 * guest is shown the hotel's Wi-Fi.
 *
 * The keys and limits mirror the API's app/hotel_checkin.py — the API checks everything again, so a
 * difference here shows up as a clear 400, never as bad data. The wording lives only here.
 *
 * The card itself is never typed or photographed in this app: there is no payment processor behind
 * it, and a card number stored here would break card-security rules (PCI DSS). The guest agrees to
 * the hold; the desk takes the card on the hotel's own terminal and records only the brand, the
 * last 4 digits, the hold and the terminal's reference.
 */

export type HotelStep = 'id' | 'card' | 'vehicle' | 'signature';

export const MAKE_MAX = 40;
export const MODEL_MAX = 40;
export const PLATE_MAX = 15;
export const CARD_REFERENCE_MAX = 40;
export const HOLD_MAX = 100_000;
export const TERMS_MAX = 3000;
export const WIFI_LIMITS = { network: 64, password: 128, note: 300 } as const;

export const CARD_BRANDS = [
  { value: 'visa', label: 'Visa' },
  { value: 'mastercard', label: 'Mastercard' },
  { value: 'amex', label: 'American Express' },
  { value: 'discover', label: 'Discover' },
  { value: 'rupay', label: 'RuPay' },
  { value: 'other', label: 'Other card' },
] as const;
export type CardBrand = (typeof CARD_BRANDS)[number]['value'];

export function cardBrandLabel(brand?: string): string {
  return CARD_BRANDS.find((b) => b.value === brand)?.label ?? 'Card';
}

export interface Vehicle {
  hasVehicle: boolean;
  make?: string;
  model?: string;
  plate?: string;
}

/** What the desk records after taking the card on its own terminal. Never a card number. */
export interface IncidentalsCard {
  brand: CardBrand;
  last4: string;
  holdAmount?: number;
  reference?: string;
}

/** While it is being typed: "" means not answered yet. */
export interface VehicleDraft {
  hasVehicle: boolean | null;
  make: string;
  model: string;
  plate: string;
}

export function emptyVehicleDraft(): VehicleDraft {
  return { hasVehicle: null, make: '', model: '', plate: '' };
}

/** A plate as the API stores it: upper case, single spaces. */
export function cleanPlate(plate: string): string {
  return plate.toUpperCase().split(/\s+/).filter(Boolean).join(' ');
}

function oneLine(text: string): string {
  return text.split(/\s+/).filter(Boolean).join(' ');
}

const PLATE = /^[A-Z0-9](?:[A-Z0-9 -]*[A-Z0-9])?$/;

/** The car to send, or the first problem to fix. */
export function toVehicle(draft: VehicleDraft): { vehicle?: Vehicle; problem?: string } {
  if (draft.hasVehicle === null) return { problem: 'Please say whether you brought a car.' };
  if (!draft.hasVehicle) return { vehicle: { hasVehicle: false } };
  const make = oneLine(draft.make);
  const model = oneLine(draft.model);
  const plate = cleanPlate(draft.plate);
  if (!make) return { problem: 'Please enter the make of the car (for example Toyota).' };
  if (make.length > MAKE_MAX) return { problem: `Please keep the make under ${MAKE_MAX} characters.` };
  if (!model) return { problem: 'Please enter the model of the car (for example Camry).' };
  if (model.length > MODEL_MAX) return { problem: `Please keep the model under ${MODEL_MAX} characters.` };
  if (!plate) return { problem: 'Please enter the license plate number.' };
  if (plate.length > PLATE_MAX || !PLATE.test(plate)) {
    return { problem: 'Please enter the plate as letters and numbers (spaces or dashes are fine).' };
  }
  return { vehicle: { hasVehicle: true, make, model, plate } };
}

/** "Toyota Camry · ABC 1234", or "No car". */
export function vehicleSummary(vehicle?: Vehicle | null): string {
  if (!vehicle) return '';
  if (!vehicle.hasVehicle) return 'No car';
  return [[vehicle.make, vehicle.model].filter(Boolean).join(' '), vehicle.plate].filter(Boolean).join(' · ');
}

// ── The card the desk took ──────────────────────────────────────────────────

export interface CardDraft {
  brand: CardBrand | '';
  last4: string;
  holdAmount: string;
  reference: string;
}

export function emptyCardDraft(holdAmount?: number | null): CardDraft {
  return { brand: '', last4: '', holdAmount: holdAmount != null ? String(holdAmount) : '', reference: '' };
}

/** Twelve digits or more, with or without spaces or dashes: a card number. */
const LOOKS_LIKE_CARD_NUMBER = /(?:\d[ -]?){12,}/;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9 \-/#.]*$/;

/** The card to send, or the first problem to fix. */
export function toCard(draft: CardDraft): { card?: IncidentalsCard; problem?: string } {
  if (!draft.brand) return { problem: 'Choose the card brand.' };
  const last4 = draft.last4.trim();
  if (!/^\d{4}$/.test(last4)) return { problem: 'Enter only the last 4 digits of the card.' };
  const card: IncidentalsCard = { brand: draft.brand, last4 };
  const hold = draft.holdAmount.trim();
  if (hold) {
    const amount = Number(hold);
    if (!Number.isFinite(amount) || amount < 0 || amount > HOLD_MAX) {
      return { problem: `The hold must be an amount between 0 and ${HOLD_MAX.toLocaleString()}.` };
    }
    card.holdAmount = Math.round(amount * 100) / 100;
  }
  const reference = oneLine(draft.reference);
  if (reference) {
    if (LOOKS_LIKE_CARD_NUMBER.test(reference)) {
      return { problem: 'That looks like a card number. Enter the approval or reference code from the terminal instead.' };
    }
    if (reference.length > CARD_REFERENCE_MAX || !REFERENCE.test(reference)) {
      return { problem: 'Enter the approval or reference code from the terminal (letters and numbers).' };
    }
    card.reference = reference;
  }
  return { card };
}

// ── Wi-Fi ───────────────────────────────────────────────────────────────────

export interface WifiDetails {
  network: string;
  password: string;
  note: string;
}

/**
 * The text of a "join this Wi-Fi" QR code, which phone cameras understand:
 * WIFI:T:WPA;S:<network>;P:<password>;; — with \ ; , : " escaped. Null without a network.
 */
export function wifiQrText(wifi?: Pick<WifiDetails, 'network' | 'password'> | null): string | null {
  if (!wifi?.network) return null;
  const escape = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
  return wifi.password
    ? `WIFI:T:WPA;S:${escape(wifi.network)};P:${escape(wifi.password)};;`
    : `WIFI:T:nopass;S:${escape(wifi.network)};;`;
}

/** The hold, worded for the guest. */
export function holdSentence(hold: number | null | undefined, money: (n: number) => string): string {
  return hold != null && hold > 0
    ? `A hold of ${money(hold)} is placed on your card for incidentals (room service, minibar, damage). It is released after you check out, less any charges.`
    : 'A hold is placed on your card for incidentals (room service, minibar, damage). It is released after you check out, less any charges.';
}
