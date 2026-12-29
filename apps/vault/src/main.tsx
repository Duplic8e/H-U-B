import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import '../../../shared/tokens.css';
import '../../../shared/ui.css';
import '../../../shared/hub-button.css';
import './ui/styles.css';
import { followTheme } from '../../../shared/theme';
import { isHubRun } from '../../../shared/hubRun';
import { App } from './app';

if (isHubRun()) {
  void import('./hubSyncRun').then((m) => m.runInHub());
} else {
  followTheme();
  const root = document.getElementById('app');
  if (root) render(<App />, root);
  registerSW({ immediate: true });
}
