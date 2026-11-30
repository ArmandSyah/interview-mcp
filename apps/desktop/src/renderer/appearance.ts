import { useSyncExternalStore } from 'react';
import '../../../../site/public/appearance.css';
import '../../../../site/public/appearance.js';

export function subscribeAppearance(update: () => void) {
  window.addEventListener('workbench-appearance', update);
  return () => window.removeEventListener('workbench-appearance', update);
}

export function currentTheme() {
  return document.documentElement.dataset.colorTheme || 'light';
}

export function useCanvasTheme() {
  const theme = useSyncExternalStore(subscribeAppearance, currentTheme);
  return theme.endsWith('dark') ? 'dark' : 'light';
}
