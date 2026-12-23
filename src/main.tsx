import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/features/themes/boot';
import { mark } from '@/features/resources/perf';
import '@/styles/index.css';
import '@/styles/polish.css';
import '@/styles/native.css';

mark('main');
import App from './App';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
