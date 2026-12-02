import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '../../../../site/public/appearance.css';
import '../../../../site/public/appearance.js';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
