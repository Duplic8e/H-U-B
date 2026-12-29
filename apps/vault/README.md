# Vault

Private documents for the Hub. Served at `/H-U-B/vault/`.

- **Encrypted on the phone.** A random master key encrypts every document and its details with AES-256-GCM. The key
  is stored only in locked form, under the passphrase and under the recovery code (PBKDF2, 1,000,000 rounds). The
  passphrase, the recovery code and the open key are never stored. Without one of the two, nobody can open the
  vault, and nobody can reset it.
- **Backed up as noise.** The data repo gets `vault/data.json` (the list) and `vault/files/<random id>` (the
  documents), all encrypted. What can be seen there: how many documents there are, their sizes, and when they
  changed. Commit messages always say "Vault sync". Deleting a document removes its file, but the encrypted copy
  stays in the repo's history.
- **Sorted and named on the phone.** `src/read/` takes the text from a PDF, or reads it off a scan or photo with
  Tesseract, and `classify.ts` turns it into a name, a category and dates by rule. Passports are named from their
  machine-readable lines. No AI or other service sees a document. Everything can be corrected by hand.
- **Adobe-only forms.** PDF.js runs with XFA on, so the Canadian immigration forms that show "Please wait..." elsewhere
  open with their answers. They are for reading only: scripts inside a PDF never run, so Validate and barcodes
  still need Adobe Reader on a computer.
- **Locks itself** after 2 minutes in the background or 10 minutes without a touch, and covers the screen in the
  app switcher.
- **Talks to nobody else.** The page's content policy lets it reach only this site and `api.github.com`. The viewer's
  and reader's own files are served from here (`lib/`, copied from npm by `vite.config.ts`).

Sync (`src/sync/`) handles only encrypted data, so Sync all on the Hub works while the vault is locked.

```sh
npm ci
npm test
npm run dev
```
