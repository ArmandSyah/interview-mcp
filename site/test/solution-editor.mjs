// Use the editor paste event. Monaco's textarea only contains a window of the document.
export function solutionEditor(page) {
  const input = page.locator("#editor textarea.inputarea");
  return {
    // Monaco uses a zero-size textarea in Firefox. Wait for the visible editor.
    waitFor: () => page.locator("#editor .monaco-editor").filter({ has: page.locator("textarea.inputarea") }).waitFor(),
    focus: () => input.focus(),
    press: key => input.press(key),
    async fill(code) {
      await input.focus();
      await input.press("ControlOrMeta+a");
      await input.evaluate((el, text) => {
        // Firefox creates its own DataTransfer for synthetic paste events.
        const event = new ClipboardEvent("paste", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
        event.clipboardData.setData("text/plain", text);
        el.dispatchEvent(event);
      }, code);
    },
    async inputValue() {
      return input.evaluate(() => {
        const prefix = "interview-workbench:practice:v1:";
        return JSON.parse(localStorage.getItem(prefix + localStorage.getItem(prefix + "last"))).code;
      });
    },
  };
}
