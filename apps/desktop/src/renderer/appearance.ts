import { useSyncExternalStore } from 'react';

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
