import { render } from 'preact';
import '../../../shared/tokens.css';
import '../../../shared/hub-button.css';
import './core/styles/fonts.css';
import './core/styles/tokens.css';
import './core/styles/base.css';
import './core/styles/components.css';
import { followTheme } from '../../../shared/theme';
import { App } from './app';
import { UpdateToast } from './core/components/UpdateToast';
import { isHubRun } from '../../../shared/hubRun';

const hubSync = isHubRun();
if (hubSync) void import('./hubSyncRun').then((m) => m.runInHub());
const root = hubSync ? null : document.getElementById('app');
// UpdateToast registers the service worker, so it must render on every screen (including first-run
// onboarding), not only inside the main app shell.
if (root) {
  followTheme();
  render(
    <>
      <App />
      <UpdateToast />
    </>,
    root,
  );
}
