# UI review for the public website and desktop

Use Tailwind Forms for shared native controls. The existing React desktop can also use Material UI for future complex controls. The website uses plain HTML and JavaScript. Desktop already includes React for its editor and whiteboard. The shared checkbox now ships as CSS that both apps load locally. [Website build](../../site/build-practice.mjs) · [Desktop dependencies](../../apps/desktop/package.json)

## The first control

The design studio applied text-field width and height to a checkbox. The visible check moved into the middle of the row. Two more implementations styled the same choice in online interviews and desktop settings. The copy-to-chat option, online consent, desktop settings, and desktop test filters now use the official Tailwind Forms checkbox. The plugin runs during the website build. Both clients use its generated stylesheet. [Source](../../site/src/choice.css) · [Tailwind Forms](https://github.com/tailwindlabs/tailwindcss-forms)

![The checkbox sits directly beside Include my design notes in the system design studio.](../media/provider-consent.png)

The check mark and the area a person can click serve different purposes. With a 16-pixel root font, the mark occupies 16 by 16 CSS pixels. The label starts eight pixels after the mark. The label and mark together provide a target at least 48 pixels high. A long label can wrap. Tab reaches the checkbox. Space or a click on the label changes the selection. System high-contrast mode uses the native checkbox. [Design browser test](../../site/practice/design/studio.test.mjs) · [Desktop browser test](../../apps/desktop/tests/e2e/provider-chat.spec.ts)

The 48-pixel height is our choice for this form. Google uses a similar distinction between the visible control and a larger touch target on Android. Android measures that guidance in density-independent pixels. The web accessibility criterion generally specifies 24 by 24 CSS pixels and permits defined exceptions. [Google touch targets](https://developer.android.com/guide/topics/ui/accessibility/views/apps-views) · [WCAG target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

## Desktop settings and test results

The desktop renderer uses the same checkbox for four local options. Three appear in **Workbench settings**. They remove a saved Claude key, remove a saved interview server key, or enable automatic sandbox startup. **Failed cases only** filters a mixed test result. The renderer uses the Tailwind `text-sm` size for these labels. Desktop loads appearance settings and theme colors at startup, including when the candidate opens settings first. The same Electron renderer ships on Windows, Linux, Apple silicon, and Intel Mac. [Settings](../../apps/desktop/src/renderer/Settings.tsx) · [Test results](../../apps/desktop/src/renderer/App.tsx) · [Desktop workflow](../../.github/workflows/desktop.yml)

![The Claude settings show a compact checkbox beside the option to remove a saved key.](../media/desktop-settings-choice.png)

## What the libraries add

| Measured build | Minified bytes | Gzip bytes | What the browser receives |
| --- | ---: | ---: | --- |
| Material UI checkbox on a plain page | 310,128 | 100,724 | React, React DOM, Emotion, Checkbox, and FormControlLabel |
| Same checkbox with React imports excluded | 116,753 | 40,947 | Component code and styling. This estimates a desktop build that already includes React. |
| Shared Tailwind checkbox in this change | 4,369 | 1,804 | CSS for this control, theme values, high-contrast support, and the MIT license |

The Material UI prototype used version 9.6.0, React 19.2.0, direct component imports, and esbuild production minification. It mounted one checkbox on demand. Chromium tested viewports of 320, 390, and 1,280 pixels. With the original page selectors, the Material label inherited a grid and centered the icon. Excluding component labels from those selectors restored the expected arrangement. The Material control then measured 42 pixels high with a 24-pixel icon box. These numbers describe the prototype in our styles. [Material UI checkboxes](https://mui.com/material-ui/react-checkbox/) · [Direct imports](https://mui.com/material-ui/guides/minimizing-bundle-size/)

Tailwind Forms supplies the native input style. Tailwind spacing utilities supply the label height and gap. The plugin runs in class-only mode, with our controls explicitly in scope. The stylesheet adds no JavaScript. The website landing page loads neither the checkbox stylesheet nor React. To regenerate it, run `npm ci` and `npm run build:choices` in `site`. The website build checks the output in CI. Desktop builds consume the checked-in output through the shared chat stylesheet. [Scoped source](../../site/src/choice.css) · [Tailwind theme](https://tailwindcss.com/docs/theme) · [Website CI](../../.github/workflows/site.yml)

## Next changes, in order

1. **Compare future settings controls.** Evaluate Material UI TextField and Select for provider settings. Compare the whole form against the shared Tailwind checkbox already in use. Keep the input names and saved values. Verify keyboard order, focus, and a restart with an existing settings file. Measure the actual desktop bundle before extending this change. [Settings dialog](../../apps/desktop/src/renderer/Settings.tsx) · [Material UI installation](https://mui.com/material-ui/getting-started/installation/)
2. **Use consistent typography.** Both apps already package Roboto locally. Use the Material body and label variants for form text. Use its spacing scale for related fields and sections. Run the same view with each existing color theme and with larger text. Keep the editor font and size under the candidate’s control. [Appearance styles](../../site/public/appearance.css) · [Material typography](https://mui.com/material-ui/customization/typography/) · [Material spacing](https://mui.com/material-ui/customization/spacing/)
3. **Test complete candidate tasks before expanding the component set.** Start with finding a question, writing an answer, sharing it, and resuming it. Also check sign-in failure, retry, and cancellation. On each task, inspect wrapping, visible focus, theme contrast, and action labels. This follows Airbnb’s practice of organizing reusable components around the product’s actual screens. [Airbnb Design](https://medium.com/airbnb-design/building-a-visual-language-behind-the-scenes-of-our-airbnb-design-system-224748775e4e)

## Before the domain change

| Candidate task | Release check |
| --- | --- |
| Open or bookmark a question | Serve the same build from the new domain root and the existing project subpath. Open and refresh a coding link and a design link. Check fonts, diagrams, scripts, and worker files. |
| Continue an existing draft | Browser storage belongs to its origin. Give candidates an export or recovery route on the old site before redirecting it. Test with an existing draft and a completed checkpoint. [Browser storage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) |
| Sign in and resume an online interview | Configure the new public origin and exact production callback in the account service. Sign in from the new domain. Resume the interview on desktop and confirm the next answer appears on the site. [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [Operator setup](deployment.md) |
| Download the desktop app | Open the Windows download in a signed-out browser. Compare the ZIP size and checksum with the release. The template now uses a public release instead of the expiring CI artifact. [Windows and Linux offline preview](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-offline-preview.981c3b1) |
| Read and navigate a form | Check a 320-pixel viewport and 400% zoom on a 1,280-pixel desktop viewport. Check the actual form with a keyboard and forced colors. Verify visible controls stay reachable. A drawing canvas can scroll independently. [Reflow criterion](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) |

The measurements cover Chromium and the tested styles. Safari, a physical touchscreen, and the new production domain still need launch checks.
