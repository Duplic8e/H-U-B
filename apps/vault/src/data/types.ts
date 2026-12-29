import type { Category } from '../read/classify';

/** What the vault knows about a document. Always encrypted, on the phone and in the cloud. */
export interface DocMeta {
  name: string;
  category: Category;
  /** The date on the document, YYYY-MM-DD. */
  date?: string;
  expiresOn?: string;
  /** The name the file came with. */
  fileName: string;
  mime: string;
  size: number;
  addedAt: string;
  /** The start of the document's text, for search. */
  text?: string;
}

export interface Doc extends DocMeta { id: string; updatedAt: string }

/** One document as it is stored and synced. `meta` is an encrypted DocMeta, empty once deleted. */
export interface DocRow { id: string; updatedAt: string; deletedAt?: string; meta: string }

/** The encrypted file on this phone. */
export interface FileRow { id: string; data: ArrayBuffer; uploaded: 0 | 1 }

/** The vault's master key, locked twice: with the passphrase and with the recovery code. Safe to store: it is
 *  useless without one of the two. */
export interface VaultKeys {
  vaultId: string;
  updatedAt: string;
  iterations: number;
  passphrase: LockedKey;
  recovery: LockedKey;
}
export interface LockedKey { salt: string; data: string }
