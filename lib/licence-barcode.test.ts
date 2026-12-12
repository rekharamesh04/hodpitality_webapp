import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  aamvaDate, licenceDescription, licenceExpired, monthAndYear, parseLicenceBarcode, parseLicenceDetails, scannerTextProblem,
  titleCase,
} from './licence-barcode';

// Made-up people in the layouts real cards use. "\n" ends an element, "\r" a subfile; the header is
// "@", LF, RS, CR, then "ANSI ", the issuer number, the AAMVA version, the state's version, the number
// of subfiles and one 10-character designator per subfile.
const LF = '\n';
const HEADER = '@\n\x1e\r';

/** A current (2016+) Virginia driver's license, with a jurisdiction subfile after it. */
const VIRGINIA_DL = HEADER + 'ANSI 636000090002DL00410278ZV03190008' +
  'DLDAQT64235789' + LF + 'DCSSAMPLE' + LF + 'DACJANE' + LF + 'DADQ' + LF + 'DBD08242015' + LF +
  'DBB01311970' + LF + 'DBA01312030' + LF + 'DBC2' + LF + 'DAYBRO' + LF + 'DAU064 in' + LF +
  'DAG123 MAIN STREET' + LF + 'DAIRICHMOND' + LF + 'DAJVA' + LF + 'DAK232690000  ' + LF +
  'DCF2424244747474786102204' + LF + 'DCGUSA' + LF + 'DDEN' + LF + 'DDFN' + LF + 'DDGN' + '\r' +
  'ZVZVA01' + '\r';

describe('parseLicenceBarcode', () => {
  it('reads a current driver’s license, and takes nothing it does not need', () => {
    expect(parseLicenceBarcode(VIRGINIA_DL)).toEqual({
      idType: 'drivers_license',
      firstName: 'JANE',
      lastName: 'SAMPLE',
      birthDate: '1970-01-31',
      expiresOn: '2030-01-31',
      idLast4: '5789',
      issuer: 'VA',
    });
  });

  it('tells a state ID card from a driver’s license', () => {
    const stateId = HEADER + 'ANSI 636014080101ID00410150' + 'IDDAQA1234567' + LF + 'DCSGARCIA' + LF +
      'DACJOSE' + LF + 'DBB07041985' + LF + 'DBA07042028' + LF + 'DAJCA' + '\r';
    expect(parseLicenceBarcode(stateId)).toMatchObject({ idType: 'state_id', lastName: 'GARCIA', idLast4: '4567', issuer: 'CA' });
  });

  it('reads Canadian dates, written year first', () => {
    const ontario = HEADER + 'ANSI 636012080001DL00410120' + 'DLDAQS1234-56789-01234' + LF + 'DCSLEE' + LF +
      'DACMIN' + LF + 'DBB19880315' + LF + 'DBA20290315' + LF + 'DAJON' + LF + 'DCGCAN' + '\r';
    expect(parseLicenceBarcode(ontario)).toMatchObject({ birthDate: '1988-03-15', expiresOn: '2029-03-15', idLast4: '1234', issuer: 'ON' });
  });

  it('reads the 2000 edition: one name field, and no state version in the header', () => {
    const old = HEADER + 'ANSI 6360100101DL00290120' + 'DLDAQ987654321' + LF + 'DAASMITH,JOHN,PAUL' + LF +
      'DBB19750102' + LF + 'DBA20270102' + LF + 'DAJFL' + '\r';
    expect(parseLicenceBarcode(old)).toMatchObject({ firstName: 'JOHN', lastName: 'SMITH', birthDate: '1975-01-02' });
  });

  it('reads the 2005 edition’s given names, and carriage-return line endings', () => {
    const v3 = HEADER + 'ANSI 636020030001DL00410120' + 'DLDAQ12345' + '\r\n' + 'DCSO\'NEIL' + '\r\n' +
      'DCTLIAM,JAMES' + '\r\n' + 'DBB02281980' + '\r\n' + 'DBA02282031' + '\r\n' + 'DAJNY' + '\r';
    expect(parseLicenceBarcode(v3)).toMatchObject({ firstName: 'LIAM', lastName: "O'NEIL", expiresOn: '2031-02-28' });
  });

  it('leaves out what the card does not give, instead of guessing', () => {
    const sparse = HEADER + 'ANSI 636000090001DL00410100' + 'DLDAQ7' + LF + 'DCSDOE' + LF + 'DACJANE' + LF +
      'DBA01312030' + LF + 'DBB13451970' + LF + 'DAJVIRGINIA' + '\r';
    const read = parseLicenceBarcode(sparse);
    expect(read).toEqual({ idType: 'drivers_license', firstName: 'JANE', lastName: 'DOE', expiresOn: '2030-01-31' });
  });

  it('refuses what is not a licence it can use', () => {
    expect(parseLicenceBarcode('')).toBeNull();
    expect(parseLicenceBarcode('https://example.com/some/qr/code/that/is/long/enough')).toBeNull();
    expect(parseLicenceBarcode('M1DOE/JANE            EABC123 JFKLAXAA 0123 345Y012A0001 100')).toBeNull(); // a boarding pass
    // No expiry, a card that says it has no name, or only a jurisdiction subfile.
    expect(parseLicenceBarcode(VIRGINIA_DL.replace('DBA01312030', 'DBA'))).toBeNull();
    expect(parseLicenceBarcode(VIRGINIA_DL.replace('DACJANE', 'DACNONE'))).toBeNull();
    expect(parseLicenceBarcode(VIRGINIA_DL.replace('ZV03190008DLDAQ', 'ZV03190008ZVDAQ').replace('DL00410278', 'ZX00410278'))).toBeNull();
    // AAMVA's header but no licence or ID subfile anywhere.
    expect(parseLicenceBarcode(HEADER + 'ANSI 636000090001ZV00410020ZVZVA01\r' + 'X'.repeat(20))).toBeNull();
  });

  it('still reads a card whose header does not follow the standard', () => {
    // Says two subfiles, lists one: some states print headers like this.
    const sloppy = VIRGINIA_DL.replace('ANSI 636000090002DL00410278ZV03190008', 'ANSI 636000090002DL00410278');
    expect(parseLicenceBarcode(sloppy)).toMatchObject({ idType: 'drivers_license', lastName: 'SAMPLE', expiresOn: '2030-01-31' });
    const garbled = VIRGINIA_DL.replace('ANSI 6360000900', 'ANSI 63600x0900');
    expect(parseLicenceBarcode(garbled)).toMatchObject({ lastName: 'SAMPLE', idLast4: '5789' });
  });
});

describe('parseLicenceDetails (the desk’s patient form)', () => {
  it('gives the full name and the address, in ordinary capitals, as well as the ID check’s read', () => {
    expect(parseLicenceDetails(VIRGINIA_DL)).toEqual({
      read: parseLicenceBarcode(VIRGINIA_DL),
      fullName: 'Jane Q Sample',
      address: '123 Main Street, Richmond, VA 23269',
    });
  });

  it('keeps a ZIP+4, a second address line and a suffix', () => {
    const text = VIRGINIA_DL
      .replace('DAK232690000  ', 'DAK232691234  ')
      .replace('DAG123 MAIN STREET', 'DAG4500 21ST STREET' + LF + 'DAHAPT 4B')
      .replace('DADQ', 'DADQUINN' + LF + 'DCUJR');
    expect(parseLicenceDetails(text)).toMatchObject({
      fullName: 'Jane Quinn Sample Jr',
      address: '4500 21st Street, Apt 4B, Richmond, VA 23269-1234',
    });
    expect(parseLicenceDetails(VIRGINIA_DL.replace('DADQ', 'DADNONE' + LF + 'DCUIII'))?.fullName).toBe('Jane Sample III');
  });

  it('finds middle names on older cards, and Canadian postal codes', () => {
    const v3 = HEADER + 'ANSI 636020030001DL00410120' + 'DLDAQ12345' + LF + 'DCSO\'NEIL-PARK' + LF +
      'DCTLIAM JAMES' + LF + 'DBB02281980' + LF + 'DBA02282031' + LF + 'DAG1 KING ST W' + LF + 'DAITORONTO' + LF +
      'DAJON' + LF + 'DAKM5H2N2' + '\r';
    expect(parseLicenceDetails(v3)).toMatchObject({ fullName: "Liam James O'Neil-Park", address: '1 King St W, Toronto, ON M5H 2N2' });
    const old = HEADER + 'ANSI 6360100101DL00290120' + 'DLDAQ987654321' + LF + 'DAASMITH,JOHN,PAUL' + LF +
      'DBB19750102' + LF + 'DBA20270102' + LF + 'DAJFL' + '\r';
    expect(parseLicenceDetails(old)).toEqual({ read: parseLicenceBarcode(old), fullName: 'John Paul Smith' });
  });

  it('gives no address when the card has no street or city, and nothing for what is not a licence', () => {
    expect(parseLicenceDetails(VIRGINIA_DL.replace('DAIRICHMOND', 'DAI'))?.address).toBeUndefined();
    expect(parseLicenceDetails('not a licence at all, just some text')).toBeNull();
  });
});

describe('titleCase', () => {
  it('writes names and places the way people do', () => {
    expect(titleCase("O'BRIEN-SMITH")).toBe("O'Brien-Smith");
    expect(titleCase('MARY ANN DE LA CRUZ')).toBe('Mary Ann De La Cruz');
    expect(titleCase('221B BAKER ST APT 3C')).toBe('221B Baker St Apt 3C');
    expect(titleCase('1ST AVE 2ND FL')).toBe('1st Ave 2nd Fl');
  });
});

describe('scannerTextProblem (a handheld scanner at the desk)', () => {
  it('says nothing about a licence that reads, or about a few stray keys', () => {
    expect(scannerTextProblem(VIRGINIA_DL)).toBeNull();
    expect(scannerTextProblem('abc')).toBeNull();
  });

  it('reads what a scanner types into a text box: its Enter key gives line feeds only', () => {
    const typed = VIRGINIA_DL.replace(/\r/g, '\n').replace(/\x1e/g, '');
    expect(parseLicenceBarcode(typed)).toMatchObject({ lastName: 'SAMPLE', expiresOn: '2030-01-31' });
  });

  it('explains a scanner that drops the line breaks, and a barcode that is not a licence', () => {
    expect(scannerTextProblem(VIRGINIA_DL.replace(/[\r\n\x1e]/g, ''))).toMatch(/without line breaks/);
    expect(scannerTextProblem('0123456789012345678901234567890')).toMatch(/not the barcode on a US driver/);
  });
});

describe('what the kiosk shows the patient', () => {
  it('names the card and its expiry month, nothing more', () => {
    const read = parseLicenceBarcode(VIRGINIA_DL)!;
    expect(licenceDescription(read)).toBe('Virginia driver’s license');
    expect(licenceDescription({ idType: 'state_id', issuer: 'TX' })).toBe('Texas ID card');
    expect(licenceDescription({ idType: 'state_id' })).toBe('ID card');
    expect(licenceDescription({ idType: 'drivers_license', issuer: 'ZZ' })).toBe('ZZ driver’s license');
    expect(monthAndYear('2030-01-31')).toBe('January 2030');
  });
});

describe('aamvaDate', () => {
  it('reads both orders and refuses impossible dates', () => {
    expect(aamvaDate('01312030')).toBe('2030-01-31');
    expect(aamvaDate('20300131')).toBe('2030-01-31');
    expect(aamvaDate('02292028')).toBe('2028-02-29');
    expect(aamvaDate('02292027')).toBeUndefined();
    expect(aamvaDate('13012030')).toBeUndefined();
    expect(aamvaDate('2030-01-31')).toBeUndefined();
    expect(aamvaDate(undefined)).toBeUndefined();
  });
});

describe('licenceExpired', () => {
  it('compares with the kiosk’s date', () => {
    expect(licenceExpired({ expiresOn: '2026-12-11' }, '2026-12-12')).toBe(true);
    expect(licenceExpired({ expiresOn: '2026-12-12' }, '2026-12-12')).toBe(false);
  });
});

describe('a real barcode, end to end', () => {
  it('prints the licence as a PDF417 barcode, reads it back with the decoder the kiosk uses, and parses it', async () => {
    const full = await import('zxing-wasm/full');
    const wasm = readFileSync(path.resolve(__dirname, '../node_modules/zxing-wasm/dist/full/zxing_full.wasm'));
    // From disk, not the CDN the package would otherwise fetch from: tests never need the network.
    await full.prepareZXingModule({
      overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer },
      fireImmediately: true,
    });
    const printed = await full.writeBarcode(VIRGINIA_DL, { format: 'PDF417', scale: 2 });
    expect(printed.error).toBe('');
    const [hit] = await full.readBarcodes(printed.image!, {
      formats: ['PDF417'], tryHarder: true, tryRotate: true, maxNumberOfSymbols: 1, textMode: 'Plain',
    });
    expect(hit?.isValid).toBe(true);
    expect(parseLicenceBarcode(hit!.text)).toMatchObject({ lastName: 'SAMPLE', expiresOn: '2030-01-31', idLast4: '5789' });
  });
});
