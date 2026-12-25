import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { isHubRun } from '../../../shared/hubRun'

if (isHubRun()) {
  void import('./hubSyncRun').then((m) => m.runInHub())
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  // The Hub's Today screen reads this. Loaded on its own, after the first paint.
  if (import.meta.env.VITE_HUB_URL) void import('./utils/hubToday').then((m) => m.keepToday())
}
