// End-to-end check of Vault on the assembled site, against a simulated GitHub.
//   Assemble the site as for hub.mjs, serve its parent, then:
//   node tests/e2e/vault.mjs http://localhost:4500/H-U-B/
// XFA_FORM=/path/to/a/real/form.pdf also opens that form, and SHOTS_DIR=/some/folder saves screenshots.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const hub = process.argv[2] ?? 'http://localhost:4500/H-U-B/';
const shots = process.env.SHOTS_DIR;
const TOKEN = 'github_pat_FAKE_vault';
const PASS = 'purple kayak sandwich';

// ---- a tiny GitHub ----
const files = new Map(); // path -> { sha, bytes, date }
const history = []; // everything ever uploaded, with its message
let sha = 0;
async function github(route) {
  const req = route.request();
  const url = new URL(req.url());
  const cors = { 'access-control-allow-origin': '*' };
  const json = (status, body) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (req.headers()['authorization'] !== `Bearer ${TOKEN}`) return json(401, { message: 'Bad credentials' });
  const m = url.pathname.match(/^\/repos\/Duplic8e\/H-U-B-helper(?:\/(contents|commits)(?:\/(.*))?)?$/);
  if (!m) return json(404, { message: 'Not Found' });
  const [, kind, rawPath] = m;
  const path = rawPath ? decodeURIComponent(rawPath) : '';
  if (!kind) return json(200, { private: true });
  if (kind === 'commits') { const f = files.get(url.searchParams.get('path')); return json(200, f ? [{ commit: { committer: { date: f.date } } }] : []); }
  const f = files.get(path);
  if (req.method() === 'PUT') {
    const body = JSON.parse(req.postData());
    if (f && !body.sha) return json(422, { message: "sha wasn't supplied" });
    if (f?.sha !== body.sha) return json(409, { message: 'conflict' });
    files.set(path, { sha: `sha${++sha}`, bytes: Buffer.from(body.content, 'base64'), date: new Date().toISOString() });
    history.push({ path, message: body.message, bytes: files.get(path).bytes });
    return json(200, { content: { sha: `sha${sha}` } });
  }
  if (req.method() === 'DELETE') {
    if (JSON.parse(req.postData()).sha !== f?.sha) return json(409, { message: 'conflict' });
    files.delete(path);
    return json(200, {});
  }
  if (f) {
    if ((req.headers()['accept'] ?? '').includes('raw')) return route.fulfill({ status: 200, headers: cors, body: f.bytes });
    return json(200, { sha: f.sha, content: '', size: f.bytes.length });
  }
  const kids = [...files].filter(([p]) => p.startsWith(`${path}/`)).map(([p, v]) => ({ name: p.slice(path.length + 1), path: p, sha: v.sha, type: 'file' }));
  return kids.length ? json(200, kids) : json(404, { message: 'Not Found' });
}

// ---- documents ----
/** A PDF from numbered objects; each is a string, or [dictionary entries, stream]. */
function pdf(objects, trailer = '') {
  let out = '%PDF-1.7\n';
  const at = objects.map((o, i) => {
    const start = out.length;
    out += `${i + 1} 0 obj\n${Array.isArray(o) ? `<<${o[0]} /Length ${o[1].length}>>\nstream\n${o[1]}\nendstream` : o}\nendobj\n`;
    return start;
  });
  const xref = out.length;
  return Buffer.from(`${out}xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${at.length + 1} /Root 1 0 R ${trailer}>>\nstartxref\n${xref}\n%%EOF`, 'latin1');
}

/** An Adobe-only form built like the immigration ones: its one real page says "Please wait", and the form itself
 *  is XFA, with the answers kept apart from the layout. */
function adobeOnlyForm() {
  const field = (name, y, caption) => `<field name="${name}" x="15mm" y="${y}mm" w="120mm" h="9mm"><ui><textEdit/></ui><caption reserve="50mm"><value><text>${caption}</text></value><font typeface="Arial" size="10pt"/></caption><font typeface="Arial" size="10pt"/></field>`;
  const template = `<template xmlns="http://www.xfa.org/schema/xfa-template/3.0/"><subform name="form1" layout="tb" locale="en_CA"><pageSet><pageArea name="Page1" id="Page1"><contentArea x="6mm" y="6mm" w="200mm" h="265mm"/><medium stock="letter" short="215.9mm" long="279.4mm"/></pageArea></pageSet><subform name="Applicant" w="200mm" h="250mm"><draw x="15mm" y="10mm" w="170mm" h="9mm"><value><text>IMM 5257 (01-2026) E APPLICATION FOR VISITOR VISA</text></value><font typeface="Arial" size="12pt"/></draw>${field('FamilyName', 25, 'Family name')}${field('Uci', 38, 'UCI')}</subform></subform></template>`;
  const datasets = '<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data><form1><Applicant><FamilyName>Tremblay</FamilyName><Uci>1122334455</Uci></Applicant></form1></xfa:data></xfa:datasets>';
  return pdf([
    '<</Type /Catalog /Pages 2 0 R /AcroForm <</Fields [] /XFA [(preamble) 6 0 R (template) 7 0 R (datasets) 8 0 R (postamble) 9 0 R]>> /NeedsRendering true>>',
    '<</Type /Pages /Kids [3 0 R] /Count 1>>',
    '<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources <</Font <</F1 5 0 R>>>>>>',
    ['', 'BT /F1 14 Tf 60 700 Td (Please wait... If this message is not eventually replaced) Tj ET'],
    '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
    ['', '<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/">'], ['', template], ['', datasets], ['', '</xdp:xdp>'],
  ]);
}

const browser = await chromium.launch();
const errors = [];
const outside = [];
async function phone() {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, colorScheme: process.env.SCHEME ?? 'light', deviceScaleFactor: shots ? 2 : 1, serviceWorkers: 'block' });
  await ctx.route('https://api.github.com/**', github);
  await ctx.addInitScript((token) => localStorage.setItem('hub-cloud', JSON.stringify({ owner: 'Duplic8e', repo: 'H-U-B-helper', token })), TOKEN);
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  page.on('request', (r) => { const u = new URL(r.url()); if (/^http/.test(u.protocol) && u.origin !== new URL(hub).origin && u.host !== 'api.github.com') outside.push(r.url()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  return { ctx, page };
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/vault-${name}.png` }); };
const waitFor = async (cond, what, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await cond()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`timed out waiting for ${what}`);
};
const uploads = () => [...files.keys()].filter((p) => p.startsWith('vault/files/')).length;
const listed = () => (files.has('vault/data.json') ? JSON.parse(files.get('vault/data.json').bytes).docs.filter((d) => !d.deletedAt).length : 0);

const maker = await browser.newPage({ viewport: { width: 1000, height: 640 } });
await maker.setContent('<h2>Canada Revenue Agency</h2><h1>T4 Statement of Remuneration Paid</h1><p>Year 2025</p><p>Employer name: Maplewood Dental Group</p><p>Employment income 61,250.00</p>');
const t4 = await maker.pdf();
await maker.setContent(`<body style="margin:30px;font:28px 'Liberation Sans',sans-serif"><b>UTOPIA PASSPORT</b><br><br>Eriksson<br>Anna Maria<br><br><br><br>
  <pre style="font:32px 'Liberation Mono','DejaVu Sans Mono',monospace">P&lt;UTOERIKSSON&lt;&lt;ANNA&lt;MARIA&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;\nL898902C36UTO7408122F3104150ZE184226B&lt;&lt;&lt;&lt;&lt;10</pre>`);
const passport = await maker.screenshot({ type: 'jpeg', quality: 90 });
await maker.close();

// ---- first phone: create the vault ----
let { ctx, page } = await phone();
await page.goto(hub);
await page.getByRole('link', { name: 'Vault', exact: true }).click();
await page.getByRole('heading', { name: 'Create your vault' }).waitFor();
await shot(page, '1-create');
await page.getByLabel('New passphrase').fill('short');
await page.getByLabel('Type it again').fill('short');
await page.getByRole('button', { name: 'Continue' }).click();
await page.getByText(/at least 12 characters/).waitFor();
await page.getByLabel('New passphrase').fill(PASS);
await page.getByLabel('Type it again').fill(PASS);
await page.getByRole('button', { name: 'Continue' }).click();
const code = await page.getByTestId('recovery-code').innerText();
await shot(page, '2-recovery');
assert(await page.getByRole('button', { name: 'Open my vault' }).isDisabled(), 'waits until the code is saved');
await page.getByLabel(/I saved it/).check();
await page.getByRole('button', { name: 'Open my vault' }).click();
await page.getByText('Add a PDF or a photo').waitFor();

// ---- documents are named and sorted: by text, by form number, and by reading a photo ----
const picker = page.getByLabel('Documents to add');
await picker.setInputFiles({ name: 'download (3).pdf', mimeType: 'application/pdf', buffer: t4 });
await page.getByText('Saved in Taxes as T4 2025').waitFor({ timeout: 30000 });
await picker.setInputFiles([
  { name: 'scan.pdf', mimeType: 'application/pdf', buffer: adobeOnlyForm() },
  { name: 'IMG_2041.jpg', mimeType: 'image/jpeg', buffer: passport },
]);
await page.getByText('2 documents sorted and named').waitFor({ timeout: 90000 });
await page.getByRole('region', { name: 'Immigration' }).getByText('Visitor Visa Application (IMM 5257)').waitFor();
await page.getByRole('region', { name: 'ID' }).getByText('Passport, Anna Eriksson').waitFor();
await page.getByText('Expires Apr 15, 2031').waitFor();
await shot(page, '3-list');

// ---- search looks inside documents ----
await page.getByLabel('Search').fill('maplewood');
await page.getByRole('region', { name: '1 found' }).getByText('T4 2025').waitFor();
await page.getByLabel('Search').fill('');

// ---- the viewer ----
await page.getByText('T4 2025').click();
await page.getByText('Page 1 of 1').waitFor();
await page.locator('.textLayer').getByText('Maplewood Dental Group').waitFor();
await shot(page, '4-pdf');
const width = () => page.locator('.pdfViewer .page').first().evaluate((el) => el.getBoundingClientRect().width);
const fitted = await width();
assert(fitted <= 393, `a page fits the screen (${fitted})`);
await page.getByRole('button', { name: 'Zoom in' }).click();
await waitFor(async () => (await width()) > fitted * 1.2, 'the page to grow');
await page.getByRole('link', { name: 'Vault', exact: true }).click();

await page.getByText('Visitor Visa Application (IMM 5257)').click();
await page.locator('.xfaLayer').getByText(/APPLICATION FOR VISITOR VISA/).waitFor();
const answers = await page.locator('.xfaLayer input, .xfaLayer textarea').evaluateAll((els) => els.map((e) => [e.value, e.readOnly]));
assert.deepEqual(answers, [['Tremblay', true], ['1122334455', true]], 'the answers show and cannot be changed by accident');
assert.equal(await page.getByText(/Please wait/).count(), 0);
const [field, sheet] = await Promise.all(['.xfaLayer .xfaTextfield', '.pdfViewer .page'].map((s) => page.locator(s).first().boundingBox()));
// 65 mm from the left of a 215.9 mm page: the form's own layout is kept.
assert(Math.abs((field.x - sheet.x) / sheet.width - 71 / 215.9) < 0.02, `the form lines up with its page (${(field.x - sheet.x) / sheet.width})`);
await page.getByRole('link', { name: 'Vault', exact: true }).click();

await page.getByText('Passport, Anna Eriksson').click();
await page.getByRole('img', { name: 'Passport, Anna Eriksson' }).waitFor();
await page.getByRole('button', { name: 'Edit details' }).click();
await page.getByRole('dialog').getByLabel('Name').fill('Anna passport');
await page.getByRole('button', { name: 'Save' }).click();
await page.getByRole('heading', { name: 'Anna passport' }).waitFor();
await page.getByRole('link', { name: 'Vault', exact: true }).click();

if (process.env.XFA_FORM) {
  await picker.setInputFiles(process.env.XFA_FORM);
  await page.getByText(/^Saved in/).waitFor({ timeout: 60000 });
  await shot(page, '5-form-saved');
  await page.getByText('Sponsorship Application (IMM 1344)', { exact: true }).click();
  await page.locator('.xfaLayer').first().waitFor();
  await page.waitForTimeout(1500);
  await shot(page, '6-form');
  await page.getByRole('link', { name: 'Vault', exact: true }).click();
}

// ---- what left the phone ----
const count = await page.locator('main .list li').count();
await waitFor(() => uploads() === count && listed() === count, 'every document to be backed up');
await page.waitForTimeout(500);
for (const { path, message, bytes } of history) {
  const text = `${path} ${message} ${bytes.toString('latin1')}`;
  assert.doesNotMatch(text, /T4 20|Passport|Eriksson|Maplewood|Tremblay|IMM|IMG_2041|Taxes|%PDF|JFIF/, `${path} is unreadable in the cloud`);
  assert(!text.includes(PASS) && !text.includes(code) && !text.includes(TOKEN), `${path} holds no secret`);
}
const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
assert.doesNotMatch(stored, /T4 20|passport|Eriksson|purple/i, 'nothing readable beside the vault');

// ---- lock ----
await page.reload();
await page.getByRole('heading', { name: 'Your vault is locked' }).waitFor();
assert.equal(await page.getByText('T4 2025').count(), 0);
await shot(page, '7-locked');
await page.getByLabel('Passphrase').fill('not the passphrase');
await page.getByRole('button', { name: 'Unlock' }).click();
await page.getByText('That passphrase is not right.').waitFor();
await page.getByLabel('Passphrase').fill(PASS);
await page.getByRole('button', { name: 'Unlock' }).click();
await page.getByText('T4 2025').waitFor();
// In the background the screen is covered at once, and after two minutes the vault is locked.
const show = (state) => page.evaluate((s) => { Object.defineProperty(document, 'visibilityState', { value: s, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, state);
await show('hidden');
assert(await page.evaluate(() => document.documentElement.classList.contains('covered')), 'covered in the app switcher');
await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 3 * 60_000; });
await show('visible');
await page.getByRole('heading', { name: 'Your vault is locked' }).waitFor();
await ctx.close();

// ---- the phone was lost: a new one, and a forgotten passphrase ----
({ ctx, page } = await phone());
await page.goto(`${hub}vault/`);
await page.getByRole('heading', { name: 'Your vault is locked' }).waitFor();
await page.getByRole('button', { name: 'Forgot your passphrase?' }).click();
await page.getByLabel('Recovery code').fill(code.toLowerCase());
await page.getByLabel('New passphrase').fill('orange bicycle museum');
await page.getByLabel('Type it again').fill('orange bicycle museum');
await page.getByRole('button', { name: 'Unlock' }).click();
await page.getByText('Anna passport').click();
await page.getByRole('img', { name: 'Anna passport' }).waitFor();

// ---- deleting removes it from the cloud too ----
await page.getByRole('button', { name: 'Edit details' }).click();
await page.getByRole('button', { name: 'Delete document' }).click();
await page.getByRole('button', { name: 'Tap again to delete for good' }).click();
await page.getByText('Deleted', { exact: true }).waitFor();
await page.getByText('T4 2025').waitFor();
// The list is decrypted again after a change, a moment after the message shows.
await waitFor(async () => (await page.getByText('Anna passport').count()) === 0, 'the document to leave the list', 5000);
await waitFor(() => uploads() === count - 1 && listed() === count - 1, 'the deletion to reach the cloud');
await page.reload();
await page.getByLabel('Passphrase').fill('orange bicycle museum');
await page.getByRole('button', { name: 'Unlock' }).click();
await page.getByText('T4 2025').waitFor();
await browser.close();

assert.deepEqual(outside, [], 'nothing but this site and GitHub is contacted');
assert.deepEqual(errors, []);
console.log(`vault e2e: ok (${count} documents)`);
