import './zod-config';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

async function mount(): Promise<void> {
  const container = document.getElementById('root');
  if (!container) throw new Error('index.html has no #root element');
  const { version, settings } = await window.maptool.getBootstrap();
  createRoot(container).render(
    <StrictMode>
      <App version={version} initialSettings={settings} />
    </StrictMode>,
  );
}

void mount();
