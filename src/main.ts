import { registerSW } from 'virtual:pwa-register';
import { followTheme } from '../shared/theme';
import { fillSummaries, refreshHome, renderHome } from './home';
import { renderSettings } from './settings';
import '../shared/tokens.css';
import '../shared/ui.css';
import './style.css';

function route(): void {
  if (location.hash === '#settings') renderSettings();
  else {
    renderHome();
    void fillSummaries();
  }
  window.scrollTo(0, 0);
}

followTheme();
window.addEventListener('hashchange', route);
// Coming back from an app: its summary and the backup times may have changed.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshHome();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) refreshHome();
});
route();

registerSW({ immediate: true });
