import React from 'react';
import { createRoot } from 'react-dom/client';
import { PREVIEW } from './nav.js';
import './styles.css';

async function start() {
  if (PREVIEW) (await import('./preview/mock.js')).installPreview();
  const { default: App } = await import('./App.jsx');
  createRoot(document.getElementById('root')).render(<App />);
}
start();
