import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

const isElectronRuntime =
  typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron');
const isFileProtocol =
  typeof window !== 'undefined' && window.location.protocol === 'file:';

if (!isElectronRuntime && !isFileProtocol) {
  const hadController =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && hadController) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    });
  }
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
