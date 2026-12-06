import { createRoot } from 'react-dom/client';
// Golos Text has the basic Cyrillic block (U+0400–045F); the skeleton's Plus
// Jakarta Sans does not. Self-hosted woff2 via Fontsource, weights as used.
import '@fontsource/golos-text/400.css';
import '@fontsource/golos-text/500.css';
import '@fontsource/golos-text/600.css';
import '@fontsource/golos-text/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import { StoreProvider } from '@/app/providers/StoreProvider';
import { I18nProvider } from '@/app/providers/I18nProvider';
import { ThemeProvider } from '@/app/providers/ThemeProvider';
import App from './App';
import './App.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

createRoot(root).render(
  <StoreProvider>
    <I18nProvider>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </I18nProvider>
  </StoreProvider>,
);
