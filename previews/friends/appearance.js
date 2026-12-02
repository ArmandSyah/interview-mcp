// Appearance preferences are local to this browser profile or desktop installation.
const key = document.documentElement.hasAttribute('data-friends-pilot') ? 'iw.friends.appearance.v1' : 'interview-workbench:appearance:v1';
const themes = new Map([
  ['system', 'Follow system'],
  ['dark', 'Dark Modern'],
  ['light', 'Light Modern'],
  ['hc-dark', 'Dark High Contrast'],
  ['hc-light', 'Light High Contrast'],
]);
const palettes = new Map([
  ['classic', 'Classic'],
  ['ocean', 'Ocean'],
  ['orchid', 'Orchid'],
]);
const dark = matchMedia('(prefers-color-scheme: dark)');
const contrast = matchMedia('(prefers-contrast: more)');
const forced = matchMedia('(forced-colors: active)');
const platform = navigator.userAgentData?.platform || navigator.platform;
const mac = /mac|iphone|ipad/i.test(platform);
const defaultFont = mac ? "Menlo, Monaco, 'Courier New', monospace"
  : /win/i.test(platform) ? "Consolas, 'Courier New', monospace" : "'Droid Sans Mono', monospace";
const defaultSize = mac ? 12 : 14;
const root = document.documentElement;

function normalize(value) {
  return {
    theme: themes.has(value?.theme) ? value.theme : 'system',
    palette: palettes.has(value?.palette) ? value.palette : 'classic',
    font: typeof value?.font === 'string' && value.font.length <= 200 &&
      CSS.supports('font-family', value.font) ? value.font : '',
    size: Number.isInteger(value?.size) && value.size >= 6 && value.size <= 100 ? value.size : defaultSize,
  };
}

function read() {
  try { return normalize(JSON.parse(localStorage.getItem(key))); }
  catch { return normalize(null); }
}

let preferences = read();

function apply() {
  let theme = preferences.theme;
  if (theme === 'system') {
    theme = dark.matches ? 'dark' : 'light';
    if (contrast.matches || forced.matches) theme = 'hc-' + theme;
  }
  root.dataset.colorTheme = theme;
  root.dataset.syntaxPalette = preferences.palette;
  root.style.setProperty('--editor-font', preferences.font || defaultFont);
  root.style.setProperty('--editor-size', preferences.size + 'px');
  root.style.setProperty('--editor-leading', mac ? '1.5' : '1.35');
  window.dispatchEvent(new Event('workbench-appearance'));
}

function save(update) {
  preferences = normalize({ ...preferences, ...update });
  try { localStorage.setItem(key, JSON.stringify(preferences)); } catch { /* Session settings still work. */ }
  apply();
}

for (const media of [dark, contrast, forced]) media.addEventListener('change', apply);
window.addEventListener('storage', (event) => {
  if (event.key !== key && event.key !== null) return;
  preferences = read();
  apply();
});
apply();

class WorkbenchAppearance extends HTMLElement {
  connectedCallback() {
    const controls = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = 'Appearance';
    controls.append(legend);
    const add = (caption, input) => {
      const label = document.createElement('label');
      label.append(caption, input);
      controls.append(label);
      return input;
    };
    const theme = add('Color theme', document.createElement('select'));
    for (const [value, label] of themes) theme.add(new Option(label, value));
    const palette = add('Syntax colors', document.createElement('select'));
    for (const [value, label] of palettes) palette.add(new Option(label, value));
    const contrastPalette = new Option('High contrast', 'contrast');
    contrastPalette.disabled = true;
    palette.add(contrastPalette);
    const font = add('Editor font family', document.createElement('input'));
    font.type = 'text';
    font.maxLength = 200;
    font.placeholder = defaultFont;
    font.spellcheck = false;
    const size = add('Editor font size (pixels)', document.createElement('input'));
    size.type = 'number';
    size.min = '6';
    size.max = '100';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Restore defaults';
    reset.addEventListener('click', () => save(normalize(null)));
    controls.append(reset);
    theme.addEventListener('change', () => save({ theme: theme.value }));
    palette.addEventListener('change', () => save({ palette: palette.value }));
    font.addEventListener('change', () => {
      const value = font.value.trim();
      if (value && !CSS.supports('font-family', value)) {
        font.setCustomValidity('Enter a font family or a comma-separated list of fonts.');
        font.reportValidity();
        return;
      }
      save({ font: value });
    });
    font.addEventListener('input', () => font.setCustomValidity(''));
    size.addEventListener('change', () => {
      if (size.value && !size.reportValidity()) return;
      save({ size: size.value ? size.valueAsNumber : defaultSize });
    });
    controls.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        event.target.blur();
      }
    });
    this.refresh = () => {
      theme.value = preferences.theme;
      const highContrast = root.dataset.colorTheme.startsWith('hc-');
      contrastPalette.hidden = !highContrast;
      palette.disabled = highContrast;
      palette.value = highContrast ? 'contrast' : preferences.palette;
      font.value = preferences.font;
      font.setCustomValidity('');
      size.value = String(preferences.size);
    };
    this.refresh();
    window.addEventListener('workbench-appearance', this.refresh);
    if (this.hasAttribute('inline')) {
      this.replaceChildren(controls);
      return;
    }
    const open = document.createElement('button');
    open.type = 'button';
    open.textContent = 'Appearance';
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Appearance');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Done';
    open.addEventListener('click', () => dialog.showModal());
    close.addEventListener('click', () => dialog.close());
    dialog.append(controls, close);
    this.replaceChildren(open, dialog);
  }

  disconnectedCallback() { window.removeEventListener('workbench-appearance', this.refresh); }
}

customElements.define('workbench-appearance', WorkbenchAppearance);
