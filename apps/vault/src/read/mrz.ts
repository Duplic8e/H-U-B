/** The machine-readable lines at the bottom of a passport or on the back of an ID card. */
export interface Mrz { kind: 'passport' | 'card'; issuer: string; surname: string; givenNames: string; expiresOn: string }

const value = (c: string) => (c === '<' ? 0 : c >= '0' && c <= '9' ? +c : c.charCodeAt(0) - 55);
const check = (s: string) => String([...s].reduce((sum, c, i) => sum + value(c) * [7, 3, 1][i % 3]!, 0) % 10);
/** Digits are often read as the letters they look like. */
const digits = (s: string) => s.replace(/[OQD]/g, '0').replace(/[IL]/g, '1').replace(/B/g, '8').replace(/S/g, '5').replace(/Z/g, '2').replace(/G/g, '6');

function date(yymmdd: string): string | null {
  const d = digits(yymmdd);
  if (!/^\d{6}$/.test(d) || +d.slice(2, 4) < 1 || +d.slice(2, 4) > 12 || +d.slice(4) < 1 || +d.slice(4) > 31) return null;
  return `20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`;
}
const title = (s: string) => s.replace(/</g, ' ').trim().toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());

function names(field: string): { surname: string; givenNames: string } {
  const [surname = '', given = ''] = field.split('<<');
  // Filler at the end is sometimes read as stray K, C or L.
  return { surname: title(surname), givenNames: title(given.replace(/<[KCL<]*$/, '')) };
}

/** Reads the lines only when the check digits for both dates agree, so a misread never becomes a wrong expiry. */
export function readMrz(text: string): Mrz | null {
  const lines = text.toUpperCase().split(/\n/).map((l) => l.replace(/[«‹]/g, '<').replace(/[^A-Z0-9<]/g, '')).filter((l) => l.length >= 26);
  const datesAgree = (birth: string, birthCheck: string, expiry: string, expiryCheck: string) =>
    check(digits(birth)) === digits(birthCheck) && check(digits(expiry)) === digits(expiryCheck);
  for (let i = 1; i < lines.length; i++) {
    const [a, b] = [lines[i - 1]!, lines[i]!];
    // Passport: P<CANSMITH<<JOHN / number, country, birth, sex, expiry
    if (/^P[A-Z<]/.test(a) && a.includes('<<') && b.length >= 28 && datesAgree(b.slice(13, 19), b[19]!, b.slice(21, 27), b[27]!)) {
      const expiresOn = date(b.slice(21, 27));
      if (expiresOn) return { kind: 'passport', issuer: a.slice(2, 5).replace(/</g, ''), ...names(a.slice(5)), expiresOn };
    }
    // Card: I<CAN... / birth, sex, expiry / SMITH<<JOHN
    const c = lines[i + 1];
    if (c && /^[ACI]/.test(a) && c.includes('<<') && datesAgree(b.slice(0, 6), b[6]!, b.slice(8, 14), b[14]!)) {
      const expiresOn = date(b.slice(8, 14));
      if (expiresOn) return { kind: 'card', issuer: a.slice(2, 5).replace(/</g, ''), ...names(c), expiresOn };
    }
  }
  return null;
}
