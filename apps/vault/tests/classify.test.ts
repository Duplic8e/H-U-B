import { describe, expect, it } from 'vitest';
import { findDates, readableName, suggest, uniqueName } from '../src/read/classify';
import { readMrz } from '../src/read/mrz';

const TODAY = '2026-12-29';
const s = (text: string, fileName = 'scan0001.pdf', title?: string) => suggest({ text, fileName, title }, TODAY);

describe('naming and sorting', () => {
  it('knows immigration forms by number, wherever the number is', () => {
    expect(s('', 'imm5257e.pdf')).toEqual({ name: 'Visitor Visa Application (IMM 5257)', category: 'Immigration' });
    expect(s('PROTECTED WHEN COMPLETED - B IMM 1344 (06-2019) E')).toEqual({ name: 'Sponsorship Application (IMM 1344)', category: 'Immigration' });
    expect(s('', 'x.pdf', 'IMM5406 E : ADDITIONAL FAMILY INFORMATION').name).toBe('Additional Family Information (IMM 5406)');
    expect(s('', 'IMM_9999.pdf').name).toBe('Immigration Form IMM 9999');
  });

  it('files permits with their expiry', () => {
    expect(s('WORK PERMIT / PERMIS DE TRAVAIL  UCI 11-2233  Date Issued: 2024/05/01  Expiry Date: 2027/05/01  Conditions: ...'))
      .toEqual({ name: 'Work Permit', category: 'Immigration', date: '2024-05-01', expiresOn: '2027-05-01' });
  });

  it('dates taxes by year, statements by month and letters by day', () => {
    expect(s('Canada Revenue Agency Notice of assessment Tax year 2025 Date issued May 4, 2026')).toMatchObject({ name: 'Notice of Assessment 2025', category: 'Taxes' });
    expect(s('T4 Statement of Remuneration Paid  Year 2025  Employer name ACME  2025')).toMatchObject({ name: 'T4 2025', category: 'Taxes' });
    expect(s('Royal Bank of Canada  Your account statement  From October 20, 2026 to November 19, 2026 Opening balance $5')).toMatchObject({ name: 'RBC Bank Statement, Oct 2026', category: 'Banking' });
    expect(s('December 3, 2026  Dear Sam, we are pleased to offer you the position')).toMatchObject({ name: 'Job Offer, Dec 3, 2026', category: 'Work' });
  });

  it('falls back to the file name, then the title, then the date', () => {
    expect(s('nothing known', 'moms_recipe-book.pdf').name).toBe('Moms recipe-book');
    expect(s('nothing known', 'IMG_2041.jpg', 'Garden plan').name).toBe('Garden plan');
    expect(s('', 'IMG_2041.jpg')).toEqual({ name: 'Document, Dec 29, 2026', category: 'Other' });
    expect(readableName('3f2a9c1e-77aa-4b1c-9d2e-001122334455.pdf')).toBeNull();
  });

  it('never takes a birth date for the document date, nor an ambiguous one', () => {
    expect(s('Patient clinic Date of birth: 1990-02-03 Visit 2026-03-04').date).toBe('2026-03-04');
    expect(findDates('07/08/2026 and 2026-02-31')).toEqual([]);
    expect(findDates('12 March 2025 / Mar. 13, 2025').map((d) => d.date)).toEqual(['2025-03-12', '2025-03-13']);
  });

  it('numbers a name that is taken', () => {
    expect(uniqueName('T4 2025', ['t4 2025', 'T4 2025 (2)'])).toBe('T4 2025 (3)');
  });
});

describe('machine-readable lines', () => {
  // The specimen from ICAO 9303.
  const passport = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10';
  it('reads a passport', () => {
    expect(readMrz(`noise\n${passport}`)).toEqual({ kind: 'passport', issuer: 'UTO', surname: 'Eriksson', givenNames: 'Anna Maria', expiresOn: '2012-04-15' });
    expect(s(passport)).toEqual({ name: 'Passport, Anna Eriksson', category: 'ID', expiresOn: '2012-04-15' });
  });
  it('reads a card', () => {
    expect(readMrz('I<UTOD231458907<<<<<<<<<<<<<<<\n7408122F1204159UTO<<<<<<<<<<<6\nERIKSSON<<ANNA<MARIA<<<<<<<<<<')).toMatchObject({ kind: 'card', surname: 'Eriksson', expiresOn: '2012-04-15' });
  });
  it('refuses lines whose check digits do not agree', () => {
    expect(readMrz(passport.replace('120415', '130415'))).toBeNull();
  });
});
