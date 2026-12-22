import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

const isProd = Boolean((import.meta as { env?: { PROD?: boolean } }).env?.PROD);

if (isProd && 'serviceWorker' in navigator && typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Non-fatal in sandboxed iframes or private browsing
    });
  });
}
