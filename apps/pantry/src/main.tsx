import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import '../../../shared/tokens.css';
import '../../../shared/ui.css';
import '../../../shared/hub-button.css';
import './ui/styles.css';
import { followTheme } from '../../../shared/theme';
import { App } from './app';
import { isHubRun } from '../../../shared/hubRun';
import { getRepo } from './data/repo';
import { HUB_URL } from './sync/sync';
import { keepToday } from './today';

if (isHubRun()) {
  void import('./hubSyncRun').then((m) => m.runInHub());
} else {
  followTheme();
  if (HUB_URL) keepToday(getRepo());
  const root = document.getElementById('app');
  if (root) render(<App />, root);
  registerSW({ immediate: true });
}
