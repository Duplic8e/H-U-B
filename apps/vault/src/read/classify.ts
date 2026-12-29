import { readMrz } from './mrz';

export const CATEGORIES = ['Immigration', 'ID', 'Taxes', 'Banking', 'Work', 'Home', 'Health', 'Insurance', 'Car', 'Education', 'Travel', 'Legal', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Source {
  /** Text read from the document, in reading order. Empty when none could be read. */
  text: string;
  /** The title stored inside a PDF. */
  title?: string;
  fileName: string;
}
export interface Suggestion { name: string; category: Category; date?: string; expiresOn?: string }

/** Canadian immigration forms and papers by number. */
const IMM: Record<string, string> = {
  '0008': 'Application for Permanent Residence',
  '1000': 'Record of Landing',
  '1294': 'Study Permit Application',
  '1295': 'Work Permit Application',
  '1344': 'Sponsorship Application',
  '5257': 'Visitor Visa Application',
  '5292': 'Confirmation of Permanent Residence',
  '5406': 'Additional Family Information',
  '5444': 'PR Card Application',
  '5475': 'Authority to Release Information',
  '5476': 'Use of a Representative',
  '5532': 'Relationship Information',
  '5562': 'Your Travels',
  '5645': 'Family Information',
  '5669': 'Schedule A, Background',
  '5688': 'Confirmation of Permanent Residence',
  '5707': 'Family Information',
  '5708': 'Visitor Extension Application',
  '5709': 'Study Permit Extension Application',
  '5710': 'Work Permit Extension Application',
};

/** How a name is dated: not at all, by year, by month or by day. */
type Dated = 'no' | 'year' | 'month' | 'day';
interface Rule { name: string; category: Category; dated: Dated; all: RegExp[]; issuer?: boolean }

/** The first rule whose patterns are all found wins, so the specific ones come first. */
const RULES: Rule[] = [
  // Immigration
  { name: 'Confirmation of Permanent Residence', category: 'Immigration', dated: 'no', all: [/confirmation of permanent residence/i] },
  { name: 'Permanent Resident Card', category: 'Immigration', dated: 'no', all: [/permanent resident card|carte de r[eé]sident permanent/i] },
  { name: 'Post-Graduation Work Permit', category: 'Immigration', dated: 'no', all: [/work permit/i, /post[- ]grad/i] },
  { name: 'Work Permit', category: 'Immigration', dated: 'no', all: [/\bwork permit\b|permis de travail/i, /\bUCI\b|\bIUC\b|conditions|immigration/i] },
  { name: 'Study Permit', category: 'Immigration', dated: 'no', all: [/\bstudy permit\b|permis d.[eé]tudes/i, /\bUCI\b|\bIUC\b|conditions|immigration/i] },
  { name: 'Visitor Record', category: 'Immigration', dated: 'no', all: [/\bvisitor record\b/i] },
  { name: 'Biometrics Instruction Letter', category: 'Immigration', dated: 'no', all: [/biometric/i, /instruction/i] },
  { name: 'Acknowledgement of Receipt', category: 'Immigration', dated: 'day', all: [/acknowledge?ment of receipt/i, /immigration|citizenship/i] },
  { name: 'Express Entry', category: 'Immigration', dated: 'day', all: [/express entry/i] },
  { name: 'Citizenship Certificate', category: 'Immigration', dated: 'no', all: [/certificate of (canadian )?citizenship|citizenship certificate/i] },
  { name: 'IELTS Results', category: 'Immigration', dated: 'year', all: [/\bIELTS\b/, /test report|band score/i] },
  { name: 'CELPIP Results', category: 'Immigration', dated: 'year', all: [/\bCELPIP\b/i] },
  { name: 'TEF Results', category: 'Immigration', dated: 'year', all: [/\bTEF\b/, /canada|r[eé]sultats/i] },
  { name: 'Credential Assessment', category: 'Immigration', dated: 'no', all: [/world education services|educational credential assessment/i] },

  // Taxes
  { name: 'Notice of Assessment', category: 'Taxes', dated: 'year', all: [/notice of (re)?assessment|avis de cotisation/i] },
  { name: 'T4', category: 'Taxes', dated: 'year', all: [/statement of remuneration paid/i] },
  { name: 'T4A', category: 'Taxes', dated: 'year', all: [/\bT4A\b/] },
  { name: 'T5', category: 'Taxes', dated: 'year', all: [/statement of investment income/i] },
  { name: 'T3', category: 'Taxes', dated: 'year', all: [/statement of trust income/i] },
  { name: 'T5008', category: 'Taxes', dated: 'year', all: [/\bT5008\b/] },
  { name: 'T2202 Tuition', category: 'Taxes', dated: 'year', all: [/\bT2202A?\b|tuition and enrolment certificate/i] },
  { name: 'RRSP Receipt', category: 'Taxes', dated: 'year', all: [/\bRRSP\b/, /contribution/i, /receipt/i] },
  { name: 'Tax Return', category: 'Taxes', dated: 'year', all: [/income tax and benefit return|\bT1 general\b/i] },

  // ID
  { name: 'Birth Certificate', category: 'ID', dated: 'no', all: [/birth certificate|certificate of birth|certificat de naissance/i] },
  { name: 'Marriage Certificate', category: 'Legal', dated: 'no', all: [/marriage certificate|certificate of marriage/i] },
  { name: "Driver's Licence", category: 'ID', dated: 'no', all: [/driver.?s licen[cs]e|permis de conduire/i] },
  { name: 'Health Card', category: 'ID', dated: 'no', all: [/health card|carte sant[eé]/i] },
  { name: 'SIN Letter', category: 'ID', dated: 'no', all: [/social insurance number/i, /confirmation|service canada/i] },
  { name: 'Police Certificate', category: 'Legal', dated: 'year', all: [/police (clearance )?certificate|criminal record check/i] },

  // Car before the general insurance and home rules
  { name: 'Car Insurance', category: 'Insurance', dated: 'year', all: [/(auto(mobile)?|car|vehicle|motor vehicle) (liability )?insurance/i] },
  { name: 'Vehicle Registration', category: 'Car', dated: 'year', all: [/vehicle (registration|permit)|certificate of registration.*vehicle/i] },
  { name: 'Car Bill of Sale', category: 'Car', dated: 'day', all: [/bill of sale/i, /\bVIN\b|vehicle/i] },

  // Home
  { name: 'Lease', category: 'Home', dated: 'year', all: [/(residential )?(tenancy|lease|rental) agreement|standard form of lease/i] },
  { name: 'Mortgage', category: 'Home', dated: 'year', all: [/mortgage (statement|agreement|commitment)/i] },
  { name: 'Property Tax Bill', category: 'Home', dated: 'year', all: [/property tax/i] },
  { name: 'Home Insurance', category: 'Insurance', dated: 'year', all: [/(home|tenant|renter|condo|property).{0,3} insurance/i] },
  { name: 'Utility Bill', category: 'Home', dated: 'month', all: [/hydro|electricity|natural gas|internet service|enbridge|water bill/i, /amount due|account number|bill date/i] },

  // Work
  { name: 'Record of Employment', category: 'Work', dated: 'year', all: [/record of employment/i] },
  { name: 'Job Offer', category: 'Work', dated: 'day', all: [/offer of employment|employment offer|pleased to offer you/i] },
  { name: 'Employment Contract', category: 'Work', dated: 'day', all: [/employment (agreement|contract)/i] },
  { name: 'Employment Letter', category: 'Work', dated: 'day', all: [/letter of employment|confirm(s|ing)? (that|the employment)/i, /employ/i] },
  { name: 'Pay Stub', category: 'Work', dated: 'day', all: [/pay ?stub|pay statement|earnings statement|net pay/i] },

  // Banking
  { name: 'Credit Card Statement', category: 'Banking', dated: 'month', issuer: true, all: [/minimum payment/i, /statement/i] },
  { name: 'Void Cheque', category: 'Banking', dated: 'no', issuer: true, all: [/void cheque|direct deposit (form|information)|pre-authorized debit/i] },
  { name: 'Investment Statement', category: 'Banking', dated: 'month', issuer: true, all: [/\b(TFSA|RRSP|FHSA|portfolio|investment)\b/i, /statement/i] },
  { name: 'Bank Statement', category: 'Banking', dated: 'month', issuer: true, all: [/account statement|statement of account|opening balance|closing balance|bank statement/i] },

  // Health
  { name: 'Immunization Record', category: 'Health', dated: 'no', all: [/immuni[sz]ation|vaccination/i] },
  { name: 'Lab Results', category: 'Health', dated: 'day', all: [/lifelabs|dynacare|laboratory report|test results/i, /patient|specimen/i] },
  { name: 'Prescription', category: 'Health', dated: 'day', all: [/prescription/i, /pharmac|refill|\bRx\b/i] },
  { name: 'Medical Report', category: 'Health', dated: 'day', all: [/patient/i, /physician|clinic|hospital|diagnosis/i] },

  // Education
  { name: 'Transcript', category: 'Education', dated: 'no', all: [/transcript/i, /university|college|school|credits|grade/i] },
  { name: 'Letter of Acceptance', category: 'Education', dated: 'year', all: [/letter of acceptance|offer of admission/i] },
  { name: 'Proof of Enrolment', category: 'Education', dated: 'day', all: [/(proof|confirmation|verification) of enrol?lment/i] },
  { name: 'Diploma', category: 'Education', dated: 'no', all: [/diploma|bachelor of|master of|doctor of philosophy/i, /confer|degree|awarded|certif/i] },

  // Travel
  { name: 'Boarding Pass', category: 'Travel', dated: 'day', all: [/boarding pass/i] },
  { name: 'Flight Itinerary', category: 'Travel', dated: 'day', all: [/itinerary|e-?ticket|booking reference/i, /flight|airline|depart/i] },
  { name: 'Hotel Booking', category: 'Travel', dated: 'day', all: [/check-?in/i, /hotel|reservation/i] },
  { name: 'Travel Insurance', category: 'Insurance', dated: 'year', all: [/travel (medical )?insurance/i] },

  { name: 'Insurance Policy', category: 'Insurance', dated: 'year', all: [/insurance/i, /policy (number|no|holder)|coverage/i] },
  { name: 'Will', category: 'Legal', dated: 'year', all: [/last will and testament/i] },
  { name: 'Power of Attorney', category: 'Legal', dated: 'year', all: [/power of attorney/i] },
  { name: 'Affidavit', category: 'Legal', dated: 'day', all: [/affidavit|statutory declaration/i] },
  { name: 'Invoice', category: 'Other', dated: 'day', all: [/\binvoice\b/i] },
  { name: 'Receipt', category: 'Other', dated: 'day', all: [/\breceipt\b/i] },
];

const ISSUERS: Array<[RegExp, string]> = [
  [/royal bank|\bRBC\b/i, 'RBC'], [/toronto.dominion|\bTD (canada trust|bank)\b/i, 'TD'], [/scotiabank|bank of nova scotia/i, 'Scotiabank'],
  [/bank of montreal|\bBMO\b/, 'BMO'], [/\bCIBC\b/, 'CIBC'], [/national bank of canada/i, 'National Bank'], [/desjardins/i, 'Desjardins'],
  [/tangerine/i, 'Tangerine'], [/simplii/i, 'Simplii'], [/EQ bank/i, 'EQ Bank'], [/wealthsimple/i, 'Wealthsimple'], [/questrade/i, 'Questrade'], [/american express|\bamex\b/i, 'Amex'],
];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAMES = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATES = new RegExp([
  String.raw`\b(\d{4})[-/. ](\d{2})[-/. ](\d{2})\b`,
  String.raw`\b(${MONTH_NAMES})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b`,
  String.raw`\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+(${MONTH_NAMES})\.?,?[\s-]+(\d{4})\b`,
].join('|'), 'gi');

const iso = (y: number, m: number, d: number): string | null => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
};
const monthOf = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** Every full date in the text that can be read only one way (07/08/2026 cannot), with the words between it and the date before it. */
export function findDates(text: string): Array<{ date: string; before: string }> {
  const found: Array<{ date: string; before: string }> = [];
  for (const m of text.matchAll(DATES)) {
    const date = m[1] ? iso(+m[1], +m[2]!, +m[3]!) : m[4] ? iso(+m[6]!, monthOf(m[4]), +m[5]!) : iso(+m[9]!, monthOf(m[8]!), +m[7]!);
    if (date) found.push({ date, before: text.slice(Math.max(0, m.index - 50), m.index).split(/\d{4}/).pop()! });
  }
  return found;
}

const EXPIRY = /expir\w*|valid (until|to|through)|date d.expiration/i;

function datesIn(text: string, today: string): { date?: string; expiresOn?: string } {
  const all = findDates(text);
  const isExpiry = (before: string) => EXPIRY.test(before);
  const expiresOn = all.find((d) => isExpiry(d.before) && d.date >= '2000')?.date;
  const date = all.find((d) => d.date !== expiresOn && d.date <= today && d.date >= '1990' && !/birth|naissance|\bDOB\b/i.test(d.before) && !isExpiry(d.before))?.date;
  return { ...(date ? { date } : {}), ...(expiresOn ? { expiresOn } : {}) };
}

/** The tax year: named as one, or the year seen most. */
function yearIn(text: string, date: string | undefined, today: string): string | undefined {
  const named = text.match(/(?:tax(?:ation)? year|for the year|year ended\D{0,20}|ann[eé]e)\D{0,12}((?:19|20)\d{2})/i)?.[1];
  if (named) return named;
  const counts = new Map<string, number>();
  for (const [y] of text.matchAll(/\b20\d{2}\b/g)) if (y <= today.slice(0, 4)) counts.set(y, (counts.get(y) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? date?.slice(0, 4);
}

const monthLabel = (date: string) => `${MONTHS[+date.slice(5, 7) - 1]!.replace(/^./, (c) => c.toUpperCase())} ${date.slice(0, 4)}`;
const dayLabel = (date: string) => `${monthLabel(date).slice(0, 3)} ${+date.slice(8)}, ${date.slice(0, 4)}`;

const NO_MEANING = /^(img|image|photo|scan(ned)?|document|doc|file|untitled|screenshot|pxl|dsc|download|adobe scan)?[\s\d()_-]*$/i;

/** A file name made readable, or null when it says nothing ("IMG_2041", "scan 3", a long code). */
export function readableName(fileName: string): string | null {
  const name = fileName.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_+]+|%20/g, ' ').replace(/\s+/g, ' ').trim();
  if (name.length < 3 || NO_MEANING.test(name) || /^[0-9a-f-]{16,}$/i.test(name)) return null;
  return name.charAt(0).toUpperCase() + name.slice(1, 80);
}

const usableTitle = (title?: string) => (title && !/^(microsoft word|untitled|document\d*$)|\.(docx?|pdf|indd|xlsx?)$/i.test(title.trim()) ? readableName(title) : null);

/** Works out what a document is from its text. Runs on the phone; nothing is sent anywhere. */
export function suggest({ text, title, fileName }: Source, today: string): Suggestion {
  const flat = text.replace(/\s+/g, ' ');

  const mrz = readMrz(text);
  if (mrz) {
    const who = [mrz.givenNames.split(' ')[0], mrz.surname].filter(Boolean).join(' ');
    const [label, category] = mrz.kind === 'passport' ? (['Passport', 'ID'] as const) : mrz.issuer === 'CAN' ? (['Permanent Resident Card', 'Immigration'] as const) : (['ID Card', 'ID'] as const);
    return { name: who ? `${label}, ${who}` : label, category, expiresOn: mrz.expiresOn };
  }

  // A form carries its number in its title, its file name or at the top. Further down it may only be mentioned.
  const form = `${title ?? ''} ${fileName} ${flat.slice(0, 700)}`.match(/IMM[\s_-]?(\d{4})(?!\d)/i)?.[1];
  if (form && (IMM[form] || /IMM[\s_-]?\d{4}/i.test(`${title ?? ''} ${fileName}`))) {
    return { name: IMM[form] ? `${IMM[form]} (IMM ${form})` : `Immigration Form IMM ${form}`, category: 'Immigration' };
  }

  const dates = datesIn(flat, today);
  // The heading says what a document is; the rest may mention many others.
  const own = `${title ?? ''} ${readableName(fileName) ?? ''}`;
  const match = (where: string) => RULES.find((r) => r.all.every((p) => p.test(where)));
  const rule = match(own) ?? match(flat.slice(0, 600)) ?? match(flat);
  if (rule) {
    const issuer = rule.issuer ? ISSUERS.find(([p]) => p.test(flat))?.[1] : undefined;
    const year = rule.dated === 'year' ? yearIn(flat, dates.date, today) : undefined;
    const base = [issuer, rule.name].filter(Boolean).join(' ');
    const when = rule.dated === 'year' ? year : dates.date && rule.dated === 'month' ? monthLabel(dates.date) : dates.date && rule.dated === 'day' ? dayLabel(dates.date) : undefined;
    return { name: when ? `${base}${rule.dated === 'year' ? ' ' : ', '}${when}` : base, category: rule.category, ...dates };
  }
  return { name: readableName(fileName) ?? usableTitle(title) ?? `Document, ${dayLabel(dates.date ?? today)}`, category: 'Other', ...dates };
}

/** Adds a number when another document already has this name. */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const names = new Set([...taken].map((n) => n.toLowerCase()));
  if (!names.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) if (!names.has(`${name} (${n})`.toLowerCase())) return `${name} (${n})`;
}
