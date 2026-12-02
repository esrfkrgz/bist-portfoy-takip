import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installLocalApiInterceptor } from './localApi.ts';
import './index.css';

// Capacitor Android/iOS ortamında PC/sunucu olmadan doğrudan cihaz içi API motorunu etkinleştir
installLocalApiInterceptor();

// Filter out cross-origin third-party script errors from CDN widgets
window.addEventListener('error', (event) => {
  if (
    event.message === 'Script error.' ||
    event.filename?.includes('tradingview.com') ||
    event.filename?.includes('tv.js')
  ) {
    // Suppress noise from external CDN scripts
    event.preventDefault();
    return true;
  }
});

// Register PWA service worker when running in a standard browser (skip Capacitor native shell)
if (
  'serviceWorker' in navigator &&
  !(window as any).Capacitor?.isNativePlatform?.()
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // ignore registration errors in dev or unsupported contexts
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
