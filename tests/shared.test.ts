import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { hubTheme, readTheme, saveTheme } from '../shared/theme';
import { hubShared } from '../shared/vite';

/** The custom properties of one top-level rule. */
function tokens(file: string, selector: string): Map<string, string> {
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const start = css.indexOf(`\n${selector} {`);
  expect(start, `${selector} in ${file}`).toBeGreaterThan(-1);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start));
  return new Map([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

describe('shared look', () => {
  // Ledger is built with Tailwind and has its own names for the same colours.
  const SAME = { '--bg': '--bg-primary', '--surface': '--card-bg', '--text': '--text-primary', '--muted': '--text-secondary', '--separator': '--border-color', '--ok': '--success', '--bar': '--bar-bg' };
  it.each([[':root', "[data-theme='light']"], [":root[data-theme='dark']", "[data-theme='dark']"]])('gives Ledger the same colours in %s', (shared, own) => {
    const ours = tokens('shared/tokens.css', shared);
    const ledger = tokens('apps/ledger/src/index.css', own);
    for (const [name, theirs] of Object.entries(SAME)) expect(ledger.get(theirs), theirs).toBe(ours.get(name));
  });

  it('rounds Ledger\'s cards like the others', () => {
    expect(readFileSync('apps/ledger/src/index.css', 'utf8')).toMatch(new RegExp(`\\.themed-card \\{[^}]*border-radius: ${tokens('shared/tokens.css', ':root').get('--radius-card')};`));
  });
});

describe('theme setting', () => {
  const painted = () => document.documentElement.getAttribute('data-theme');
  const runInlineScript = () => new Function(hubShared().transformIndexHtml()[0]!.children)();
  beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });

  it('follows the device until something is picked', () => {
    expect(readTheme()).toBe('system');
    runInlineScript();
    expect(painted()).toBe('light');
  });

  it('starts from the theme Ledger already had, until one is picked in the Hub', () => {
    localStorage.setItem('financial-dashboard-theme', JSON.stringify({ state: { preference: 'dark' }, version: 2 }));
    expect(readTheme()).toBe('dark');
    expect(hubTheme()).toBeNull();
    runInlineScript();
    expect(painted()).toBe('dark');
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content).toBe('#000000');
    saveTheme('light');
    expect(painted()).toBe('light');
    runInlineScript();
    expect(painted()).toBe('light');
  });

  it('ignores a damaged entry', () => {
    localStorage.setItem('financial-dashboard-theme', '{');
    runInlineScript();
    expect(painted()).toBe('light');
    expect(readTheme()).toBe('system');
  });
});
