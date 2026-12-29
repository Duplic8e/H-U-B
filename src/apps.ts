/**
 * Every app the Hub serves. Each lives in this repo under apps/<id>. To add one: add an
 * entry here, then add its build to .github/workflows/deploy.yml. The app is served at
 * `<hub>/<id>/`, and keeps its cloud data under `<id>/` in the data repo.
 */
export interface HubApp {
  /** URL segment and data-repo folder. Lowercase, no slashes. */
  id: string;
  name: string;
  /** Main file the app writes to the data repo, used for "last backed up". */
  dataFile: string;
  /** Tile accent. */
  color: string;
  /** App-icon fill, an iOS-style top-to-bottom gradient. */
  gradient: [string, string];
  /** Inner SVG markup for a 24x24 stroke icon. */
  icon: string;
  /** Leaves no summary for Today. */
  noToday?: boolean;
}

export const APPS: HubApp[] = [
  {
    id: 'ledger',
    name: 'Ledger',
    dataFile: 'ledger/data.json',
    color: '#34c759',
    gradient: ['#3ddc6b', '#1f9e47'],
    icon: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  },
  {
    id: 'torque',
    name: 'Torque',
    dataFile: 'torque/data.json',
    color: '#ff9f0a',
    gradient: ['#ffb340', '#ff7a00'],
    icon: '<circle cx="12" cy="12" r="9"/><path d="M12 12 16.5 7.5"/><path d="M12 3v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 7l1.4-1.4"/>',
  },
  {
    id: 'lift',
    name: 'Lift',
    dataFile: 'lift/data.json',
    color: '#ff3b30',
    gradient: ['#ff5e6c', '#d70015'],
    icon: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  },
  {
    id: 'french',
    name: 'French',
    dataFile: 'french/data.json',
    color: '#3478f6',
    gradient: ['#4f8cff', '#1f4fd8'],
    icon: '<rect x="3" y="5" width="14" height="11" rx="2"/><path d="M7 19h12a2 2 0 0 0 2-2V9"/><path d="M7 12.5 9.5 8l2.5 4.5M8 11h3"/>',
  },
  {
    id: 'pantry',
    name: 'Pantry',
    dataFile: 'pantry/data.json',
    color: '#30b0c7',
    gradient: ['#4fd0de', '#00798a'],
    icon: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M8 9v6M12 9v6M16 9v6"/>',
  },
  {
    id: 'vault',
    name: 'Vault',
    dataFile: 'vault/data.json',
    color: '#5e5ce6',
    gradient: ['#8583ff', '#3f39b8'],
    icon: '<path d="M6 3h8l5 5v13H6zM14 3v5h5"/><rect x="9" y="13.5" width="7" height="4.5" rx="1"/><path d="M10.7 13.5v-1a1.8 1.8 0 0 1 3.6 0v1"/>',
    // A summary is not encrypted, so not even a document's name goes into one.
    noToday: true,
  },
];
