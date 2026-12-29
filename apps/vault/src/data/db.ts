import Dexie, { type Table } from 'dexie';
import type { DocRow, FileRow } from './types';

/** Everything here is encrypted, except the bookkeeping in `kv`. */
export class VaultDB extends Dexie {
  docs!: Table<DocRow, string>;
  files!: Table<FileRow, string>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor(name = 'vault') {
    super(name);
    this.version(1).stores({ docs: 'id', files: 'id, uploaded', kv: 'key' });
  }
}
