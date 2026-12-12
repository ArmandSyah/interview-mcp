# Material UI review for Interview Workbench

**Recommendation.** Prioritize laptop and desktop displays. Start with the question library, editor toolbar and feedback panels. Evaluate Material UI (MUI) components in a desktop prototype. Share their typography, spacing, colors and interaction rules with the website. Keep the existing Monaco editor and local Roboto font.

Desktop already uses React. The website uses HTML and JavaScript modules. A full MUI conversion would add React to the website and change its loading path. Start with the [desktop catalog](../apps/desktop/src/renderer/QuestionCatalog.tsx) and compare its startup time, keyboard controls and visual layout with the current dialog. Measure compressed JavaScript size and time to the first usable search field before extending the change.

## What other products do

| Product | Evidence | Apply to Workbench |
| --- | --- | --- |
| [Chatbox](https://github.com/chatboxai/chatbox/blob/1120dbe63fce3928f7ec0dd59430cd4269f1b2b9/src/renderer/hooks/useTouchLayout.ts) | Its renderer uses MUI media queries for pointer type and screen size. Its [notifications](https://github.com/chatboxai/chatbox/blob/1120dbe63fce3928f7ec0dd59430cd4269f1b2b9/src/renderer/components/common/Toasts.tsx) use MUI buttons and snackbars. | Make touch controls larger even on wide tablets. Give failed saves a visible recovery action. |
| [Backstage catalog](https://github.com/backstage/backstage/blob/master/plugins/catalog/src/components/CatalogPage/DefaultCatalogPage.tsx) | The catalog uses a legacy Material UI component alongside Backstage components. One list provider connects filters and results. | Keep one filter state across layout changes. Preserve search and scroll position when the learner returns. |
| [React-admin demo](https://github.com/marmelab/react-admin/blob/master/examples/demo/src/products/ProductList.tsx) | This reference app uses MUI to detect small screens and expose a filter button. | Keep search visible on phones. Move secondary filters into a panel that shows the active filter count. |

The [MUI showcase](https://mui.com/material-ui/discover-more/showcase/) lists OpenClassrooms and Codementor. Those historical entries do not verify their current implementation. The examples above identify specific components in source code. The sizes below are proposals for Workbench.

## Changes in the local build

1. **Keep all three panes usable.** On desktop, widen the question reader on large screens. Reserve room for the editor even when the coach is visible. On the website, use more horizontal space for the editor. Limit the question column to 560 pixels. Keep the Run and Submit controls visible. See [desktop styles](../apps/desktop/src/renderer/styles.css) and [web styles](../site/practice/practice.css).
2. **Make text fields easier to see.** The previous border had contrast of 1.57 to 1 against the light canvas. On dark surfaces, it measured 2.14 to 1 against the canvas and 1.69 to 1 against the field. The new [field borders](../site/public/appearance.css) use `#858585` on light and `#898989` on dark. Both exceed 3 to 1 against the field and canvas. Decorative separators and high contrast themes retain their colors. [W3C guidance on necessary control boundaries](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
3. **Use a common type scale.** Desktop question text increased from 12 to 16 pixels. Toolbar and feedback controls increased from 11 to 14 pixels. Shared sizes use rem units. The [catalog](../apps/desktop/src/renderer/question-catalog.css) has 40-pixel search and filter fields. The editor keeps its own font preferences. [MUI typography](https://mui.com/material-ui/customization/typography/) · [MUI spacing](https://mui.com/material-ui/customization/spacing/)

## Follow-up work

- **Make navigation work from the keyboard.** The [desktop workspace](../apps/desktop/src/renderer/App.tsx) marks selected tabs with a CSS class. The [web workspace](../site/practice/practice.mjs) uses pressed buttons. Adopt [MUI Tabs](https://mui.com/material-ui/react-tabs/) on desktop and the [W3C tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) on web. Tab should enter on the selected tab. Arrow keys should move between tabs. Keep Export outside the tab group. Give each desktop [splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/) keyboard focus, arrow controls and a larger pointer target than its four-pixel line. Verify that resizing and switching panels preserve code, selection, scroll position and results.

- **Find a question.** Move search above the suggested questions. Keep one catalog with Free and Pro labels, plus topic, difficulty and progress filters. Preserve the distinction between passing examples and submitting a solution. Test Back, refresh, clear filters and a return to a saved draft. Replace “Connect the practice engine” in the desktop catalog with the actual load error and a retry action.
- **Run and recover.** Show where code will run before consent. Keep an unavailable runner separate from a wrong answer. Show **Retry** beside the error. Preserve the previous result, draft and selected language. Use a [snackbar](https://mui.com/material-ui/react-snackbar/) for a successful copy. Keep save failures visible until recovery. Test cancellation and reconnect in all eight languages.
- **Keep checkbox sizing consistent.** The [shared Tailwind styles](../site/src/choice.css) already pair the checkbox with its label. Preserve the 16-pixel box, eight-pixel gap and 48-pixel label height. Test wrapping, label clicks and Space for code and design notes. Extend the [desktop test](../apps/desktop/tests/e2e/provider-chat.spec.ts) and [web test](../site/test/online-panel-browser.mjs). Pair any MUI checkbox with [FormControlLabel](https://mui.com/material-ui/react-checkbox/). Follow [MUI layer order](https://mui.com/material-ui/integrations/tailwindcss/tailwindcss-v4/) so Tailwind overrides remain predictable.

## Evidence and limits

The local Chromium and Electron tests measured these widths in CSS pixels. Desktop kept the coach open. The web app shows feedback below the editor.

| Window | Desktop question | Desktop editor | Website question | Website editor |
| --- | ---: | ---: | ---: | ---: |
| 1366 × 768 | 368 | 585 | 437 | 821 |
| 1440 × 900 | 388 | 639 | 461 | 867 |
| 1920 × 1080 | 479 | 1028 | 560 | 1118 |

The [web test](../site/test/appearance-browser.mjs) checks both themes, control visibility and field contrast. The [Electron test](../apps/desktop/tests/e2e/question-panel.spec.ts) checks the split layout and control sizes. Check packaged builds on Windows, macOS and Linux at 200% zoom before release. The local changes use existing shared styles. The MUI prototype remains a recommendation.

Phone layout work is deferred. At 390 × 844, only 14 pixels of the first URL shortener answer field appeared before scrolling. If phone work resumes, check the entire field in [studio.test.mjs](../site/practice/design/studio.test.mjs).
