/**
 * The barcode on the back of a US driver's license or state ID card: what it says, as the API takes it.
 *
 * Every US state (and Canadian province) prints a PDF417 barcode in the AAMVA DL/ID format; REAL ID cards
 * must carry it (6 CFR 37.19). Its text is a header, then "data elements": a three-letter code and a value
 * per line — DCS family name, DAC first name, DBB birth date, DBA expiry, DAQ licence number, DAJ state.
 *
 * Only what the API needs is taken out (see app/intake.py, clean_barcode_read): the kind of card, the
 * names and birth date to compare with the patient's record, the expiry, the last 4 characters of the
 * number and the issuing state. The rest (address, height, eye colour…) is never looked at. The API keeps
 * only the ID details and whether the name and birth date matched.
 *
 * A barcode is not proof that the card is genuine or belongs to the person holding it: staff still look.
 */

export type LicenceIdType = 'drivers_license' | 'state_id';

/** What the kiosk sends with the photos (`barcode` on PUT …/intake/id). */
export interface LicenceRead {
  idType: LicenceIdType;
  firstName: string;
  lastName: string;
  /** YYYY-MM-DD. */
  expiresOn: string;
  /** YYYY-MM-DD, when the card has one that makes sense. */
  birthDate?: string;
  /** The last 4 letters or digits of the licence number. Never the whole number. */
  idLast4?: string;
  /** Two letters: the state or province that issued it. */
  issuer?: string;
}

/**
 * An 8-digit AAMVA date as YYYY-MM-DD, or undefined. US cards write MMDDCCYY, Canadian ones (and the
 * 2000 edition) CCYYMMDD; the two cannot be confused, because no year is 1231 or less.
 */
export function aamvaDate(value: string | undefined): string | undefined {
  const digits = (value ?? '').trim();
  if (!/^\d{8}$/.test(digits)) return undefined;
  const yearFirst = Number(digits.slice(0, 4)) > 1231;
  const [y, m, d] = yearFirst
    ? [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6, 8)]
    : [digits.slice(4, 8), digits.slice(0, 2), digits.slice(2, 4)];
  const when = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (when.getUTCFullYear() !== Number(y) || when.getUTCMonth() !== Number(m) - 1 || when.getUTCDate() !== Number(d)) {
    return undefined;
  }
  return `${y}-${m}-${d}`;
}

/** The subfile types this header lists ("DL", "ID", "ZV"…), or null when it is not an AAMVA header. */
function subfileTypes(text: string): { types: string[]; bodyStart: number } | null {
  // "@", then line feed, record separator, carriage return; then "ANSI " (or "AAMVA" on the oldest cards).
  const at = text.search(/ANSI |AAMVA/);
  if (at < 0 || at > 10) return null;
  let pos = at + 5;
  const iinAndVersion = /^(\d{6})(\d{2})/.exec(text.slice(pos));
  if (!iinAndVersion) return null;
  const version = Number(iinAndVersion[2]);
  pos += 8;
  if (version >= 2) pos += 2; // the state's own version number
  const entries = Number(text.slice(pos, pos + 2));
  if (!Number.isInteger(entries) || entries < 1 || entries > 20) return null;
  pos += 2;
  const types: string[] = [];
  for (let i = 0; i < entries; i += 1) {
    const designator = text.slice(pos, pos + 10);
    if (!/^[A-Z]{2}\d{8}$/.test(designator)) return null;
    types.push(designator.slice(0, 2));
    pos += 10;
  }
  return { types, bodyStart: pos };
}

/**
 * For a card whose header does not follow the standard (a wrong subfile count, say — some states print
 * them): the first DL or ID subfile, found by its first element. PDF417 has its own error correction, so
 * a read is never half right; an odd header is how the card was printed, and its elements still count.
 */
function looseHeader(text: string): { types: string[]; bodyStart: number } | null {
  const at = text.search(/ANSI |AAMVA/);
  if (at < 0 || at > 10) return null;
  const subfile = /(DL|ID)(?=D[A-Z]{2})/.exec(text.slice(at));
  return subfile ? { types: [subfile[1]], bodyStart: at + subfile.index } : null;
}

/** Each data element's first value, by its three-letter code. */
function dataElements(body: string, types: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (let line of body.split(/[\r\n]+/)) {
    // A subfile starts with its type: "DLDAQ…" is the DL subfile's first element, DAQ.
    if (line.length > 5 && types.includes(line.slice(0, 2)) && /^D[A-Z]{2}/.test(line.slice(2))) line = line.slice(2);
    const match = /^(D[A-Z]{2})(.*)$/.exec(line);
    if (match && !out.has(match[1])) out.set(match[1], match[2].trim());
  }
  return out;
}

/** A name as the card spells it, or '' when it is missing or the card says it has none. */
function cleanName(value: string | undefined): string {
  const name = (value ?? '').replace(/\s+/g, ' ').trim();
  return /^(NONE|UNAVL|UNKNOWN)$/i.test(name) ? '' : name.slice(0, 80);
}

/**
 * What the barcode text says, or null when it is not a licence or state ID we can use (another barcode,
 * a damaged read, or no names or expiry).
 */
export function parseLicenceBarcode(text: string): LicenceRead | null {
  if (typeof text !== 'string' || text.length < 30) return null;
  const header = subfileTypes(text) ?? looseHeader(text);
  if (!header) return null;
  const idType: LicenceIdType | null = header.types.includes('DL') ? 'drivers_license'
    : header.types.includes('ID') ? 'state_id' : null;
  if (!idType) return null;
  const el = dataElements(text.slice(header.bodyStart), header.types);

  // Names: family and first names on every card since 2003 (DCS, DAC); before that the given names
  // together (DCT), or the whole name as "LAST,FIRST,MIDDLE" (DAA).
  const full = (el.get('DAA') ?? '').split(',');
  const lastName = cleanName(el.get('DCS') ?? el.get('DAB') ?? (full.length > 1 ? full[0] : ''));
  const givenNames = el.get('DAC') ?? el.get('DCT')?.split(/[,\s]+/)[0] ?? (full.length > 1 ? full[1] : '');
  const firstName = cleanName(givenNames);
  const expiresOn = aamvaDate(el.get('DBA'));
  if (!lastName || !firstName || !expiresOn) return null;

  const read: LicenceRead = { idType, firstName, lastName, expiresOn };
  const birthDate = aamvaDate(el.get('DBB'));
  if (birthDate) read.birthDate = birthDate;
  const number = (el.get('DAQ') ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (number.length >= 2) read.idLast4 = number.slice(-4);
  const issuer = (el.get('DAJ') ?? '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(issuer)) read.issuer = issuer;
  return read;
}

/** True when the card's expiry date is before `today` (YYYY-MM-DD, the kiosk's own date). */
export function licenceExpired(read: Pick<LicenceRead, 'expiresOn'>, today: string): boolean {
  return read.expiresOn < today;
}
