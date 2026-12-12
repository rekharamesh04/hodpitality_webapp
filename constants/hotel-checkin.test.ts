import { describe, expect, it } from 'vitest';
import {
  cardBrandLabel, cleanPlate, emptyCardDraft, emptyVehicleDraft, holdSentence, toCard, toVehicle, vehicleSummary, wifiQrText,
} from './hotel-checkin';
import { isIntakeDocument } from './intake';

const money = (n: number) => `$${n}`;

describe('toVehicle', () => {
  it('needs an answer', () => {
    expect(toVehicle(emptyVehicleDraft()).problem).toMatch(/car/i);
  });

  it('no car is enough', () => {
    expect(toVehicle({ ...emptyVehicleDraft(), hasVehicle: false, make: 'ignored' })).toEqual({ vehicle: { hasVehicle: false } });
  });

  it('a car needs make, model and plate, tidied as the API stores them', () => {
    expect(toVehicle({ hasVehicle: true, make: '  Toyota ', model: 'Camry  LE', plate: ' abc  1234 ' })).toEqual({
      vehicle: { hasVehicle: true, make: 'Toyota', model: 'Camry LE', plate: 'ABC 1234' },
    });
    expect(toVehicle({ hasVehicle: true, make: '', model: 'Camry', plate: 'ABC1' }).problem).toMatch(/make/);
    expect(toVehicle({ hasVehicle: true, make: 'Toyota', model: ' ', plate: 'ABC1' }).problem).toMatch(/model/);
    expect(toVehicle({ hasVehicle: true, make: 'Toyota', model: 'Camry', plate: '' }).problem).toMatch(/plate/);
  });

  it('refuses a plate the API would refuse', () => {
    for (const plate of ['ABC#123', '-ABC', 'ABC-', 'A'.repeat(16)]) {
      expect(toVehicle({ hasVehicle: true, make: 'Toyota', model: 'Camry', plate }).problem).toBeTruthy();
    }
    expect(toVehicle({ hasVehicle: true, make: 'Toyota', model: 'Camry', plate: 'mh-12-ab-1234' }).vehicle?.plate).toBe('MH-12-AB-1234');
  });
});

describe('toCard', () => {
  const ok = { brand: 'visa' as const, last4: '4242', holdAmount: '', reference: '' };

  it('brand and last 4 digits', () => {
    expect(toCard(ok)).toEqual({ card: { brand: 'visa', last4: '4242' } });
    expect(toCard({ ...ok, holdAmount: '150.499', reference: ' AUTH  83/1 ' })).toEqual({
      card: { brand: 'visa', last4: '4242', holdAmount: 150.5, reference: 'AUTH 83/1' },
    });
  });

  it('never takes a card number', () => {
    expect(toCard({ ...ok, last4: '4242424242424242' }).problem).toMatch(/last 4/);
    expect(toCard({ ...ok, last4: '424' }).problem).toMatch(/last 4/);
    expect(toCard({ ...ok, reference: '4242 4242 4242 4242' }).problem).toMatch(/card number/);
    expect(toCard({ ...ok, reference: '4242-4242-4242' }).problem).toMatch(/card number/);
  });

  it('checks the rest', () => {
    expect(toCard({ ...ok, brand: '' }).problem).toMatch(/brand/);
    expect(toCard({ ...ok, holdAmount: '-1' }).problem).toMatch(/hold/);
    expect(toCard({ ...ok, holdAmount: 'lots' }).problem).toMatch(/hold/);
    expect(toCard({ ...ok, reference: '<b>' }).problem).toMatch(/approval/);
  });

  it('starts with the hotel’s hold filled in', () => {
    expect(emptyCardDraft(150).holdAmount).toBe('150');
    expect(emptyCardDraft(null).holdAmount).toBe('');
  });
});

describe('wifiQrText', () => {
  it('is the join-Wi-Fi format phone cameras read, escaped', () => {
    expect(wifiQrText({ network: 'Grand Guest', password: 'pa;ss:wo,rd"\\' }))
      .toBe('WIFI:T:WPA;S:Grand Guest;P:pa\\;ss\\:wo\\,rd\\"\\\\;;');
    expect(wifiQrText({ network: 'Open', password: '' })).toBe('WIFI:T:nopass;S:Open;;');
    expect(wifiQrText({ network: '', password: 'x' })).toBeNull();
    expect(wifiQrText(null)).toBeNull();
  });
});

describe('wording', () => {
  it('names the hold when there is one', () => {
    expect(holdSentence(150, money)).toContain('$150');
    expect(holdSentence(null, money)).not.toContain('$');
    expect(holdSentence(0, money)).not.toContain('$');
  });

  it('summarises a car and a card', () => {
    expect(vehicleSummary({ hasVehicle: true, make: 'Toyota', model: 'Camry', plate: 'ABC 1234' })).toBe('Toyota Camry · ABC 1234');
    expect(vehicleSummary({ hasVehicle: false })).toBe('No car');
    expect(vehicleSummary(null)).toBe('');
    expect(cardBrandLabel('amex')).toBe('American Express');
    expect(cardBrandLabel('nope')).toBe('Card');
    expect(cleanPlate('  ab   12 ')).toBe('AB 12');
  });

  it('a signed registration card is kept with the guest, like intake files', () => {
    expect(isIntakeDocument('signature')).toBe(true);
  });
});
