/**
 * The barcode on the back of a US driver's license or state ID card: what it says, as the API takes it.
 *
 * Every US state (and Canadian province) prints a PDF417 barcode in the AAMVA DL/ID format; REAL ID cards
 * must carry it (6 CFR 37.19). Its text is a header, then "data elements": a three-letter code and a value
 * per line — DCS family name, DAC first name, DBB birth date, DBA expiry, DAQ licence number, DAJ state.
 *
 * Two uses, kept apart:
 *  - The ID check (parseLicenceBarcode, kiosk and desk): only what the API needs — the kind of card, the
 *    names and birth date to compare with the patient's record, the expiry, the last 4 characters of the
 *    number and the issuing state. The API keeps only the ID details and whether the name and birth date
 *    matched (see app/intake.py, clean_barcode_read).
 *  - Filling in the desk's patient form (parseLicenceDetails, desk only, its own setting): the full name,
 *    birth date and address as well, put into the form for staff to check and save. Nothing is sent until
 *    they save it.
 * Height, eye colour and the rest are never looked at.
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

/** What the desk's patient form can be filled with: the ID check's read, plus the name and address in full. */
export interface LicenceDetails {
  read: LicenceRead;
  /** "Jane Q Sample Jr", in ordinary capitals. */
  fullName: string;
  /** "123 Main Street, Apt 4, Richmond, VA 23269", when the card has a street and city. */
  address?: string;
}

const UNSET = /^(NONE|UNAVL|UNKNOWN|N\/A)$/i;

/**
 * A name or place from the card (which prints capitals) in ordinary capitals: "O'BRIEN-SMITH" →
 * "O'Brien-Smith", "21ST STREET APT 4B" → "21st Street Apt 4B". "MCDONALD" becomes "Mcdonald": staff
 * see the result before it is saved.
 */
export function titleCase(value: string): string {
  return value.replace(/[A-Za-z]+/g, (word: string, at: number, all: string) => {
    if (/\d/.test(all[at - 1] ?? '')) return /^(st|nd|rd|th)$/i.test(word) ? word.toLowerCase() : word.toUpperCase();
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

/** A US ZIP or Canadian postal code as people write it: "232690000" → "23269", "232691234" → "23269-1234". */
function postalCode(value: string | undefined): string {
  const code = (value ?? '').replace(/\s+/g, '').toUpperCase();
  if (/^\d{9}$/.test(code)) return code.endsWith('0000') ? code.slice(0, 5) : `${code.slice(0, 5)}-${code.slice(5)}`;
  if (/^\d{5}/.test(code)) return code.slice(0, 5);
  if (/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(code)) return `${code.slice(0, 3)} ${code.slice(3)}`;
  return code.slice(0, 10);
}

/**
 * The licence with the patient's full name and address, for the desk's patient form; null as for
 * parseLicenceBarcode.
 */
export function parseLicenceDetails(text: string): LicenceDetails | null {
  const read = parseLicenceBarcode(text);
  if (!read) return null;
  const header = subfileTypes(text) ?? looseHeader(text);
  const el = dataElements(text.slice(header!.bodyStart), header!.types);
  const clean = (code: string) => {
    const value = (el.get(code) ?? '').replace(/\s+/g, ' ').trim();
    return UNSET.test(value) ? '' : value.slice(0, 80);
  };

  // Middle names: their own element since 2005 (DAD); before that after the first name (DCT), or third in DAA.
  const full = (el.get('DAA') ?? '').split(',');
  const middle = clean('DAD') || (el.get('DCT') ?? '').trim().split(/[,\s]+/).slice(1).join(' ')
    || (full.length > 2 ? full.slice(2).join(' ').trim() : '');
  const suffix = clean('DCU') || clean('DAE');
  const fullName = [read.firstName, middle, read.lastName].filter(Boolean).map(titleCase).join(' ')
    + (suffix ? ` ${/^(I{1,3}|IV|V)$/i.test(suffix) ? suffix.toUpperCase() : titleCase(suffix)}` : '');

  const street = [clean('DAG'), clean('DAH')].filter(Boolean).map(titleCase).join(', ');
  const city = titleCase(clean('DAI'));
  const region = [read.issuer ?? clean('DAJ').toUpperCase(), postalCode(el.get('DAK'))].filter(Boolean).join(' ');
  const details: LicenceDetails = { read, fullName };
  if (street && city) details.address = [street, city, region].filter(Boolean).join(', ');
  return details;
}

/**
 * Why a handheld scanner's text did not read as a licence, in words for the desk; null when it did
 * or there is too little to tell. Scanners act as keyboards, and many leave out the line breaks
 * between a licence's fields unless they are set to send them.
 */
export function scannerTextProblem(text: string): string | null {
  if (parseLicenceBarcode(text)) return null;
  if (text.trim().length < 20) return null;
  if (!/ANSI |AAMVA/.test(text)) return 'That was not the barcode on a US driver\u2019s license or state ID. Scan the large barcode on the back.';
  if (!/[\r\n]/.test(text.slice(text.search(/ANSI |AAMVA/)))) {
    return 'The scanner sent the barcode without line breaks between its fields. Set it to send control characters (its manual calls this "AAMVA" or "driver\u2019s license" mode), or use the camera.';
  }
  return 'The barcode was read, but the license\u2019s name or expiry date is missing from it. Enter the details by hand.';
}

const ISSUERS: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  AS: 'American Samoa', GU: 'Guam', MP: 'Northern Mariana Islands', PR: 'Puerto Rico', VI: 'U.S. Virgin Islands',
  AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island',
  QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon',
};

/** "Virginia driver's license", "Texas ID card": the card in words, from what the barcode says. */
export function licenceDescription(read: Pick<LicenceRead, 'idType' | 'issuer'>): string {
  const place = read.issuer ? ISSUERS[read.issuer] ?? read.issuer : '';
  const kind = read.idType === 'drivers_license' ? 'driver\u2019s license' : 'ID card';
  return place ? `${place} ${kind}` : kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** "May 2030": an expiry date the way it is said aloud, whatever the browser's time zone. */
export function monthAndYear(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** True when the card's expiry date is before `today` (YYYY-MM-DD, the kiosk's own date). */
export function licenceExpired(read: Pick<LicenceRead, 'expiresOn'>, today: string): boolean {
  return read.expiresOn < today;
}
