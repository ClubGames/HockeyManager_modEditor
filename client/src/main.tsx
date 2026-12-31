import '@fontsource-variable/inter';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { resolveBackend } from './backend';

// Detect storage (server API or browser IndexedDB) before the first render,
// so every page sees the final backend on its first data load.
resolveBackend()
  .catch(() => undefined)
  .finally(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
