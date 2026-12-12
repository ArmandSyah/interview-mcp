// Use the editor paste event. Monaco's textarea only contains a window of the document.
export function solutionEditor(page) {
  const input = page.locator("#editor textarea.inputarea");
  return {
    waitFor: () => input.waitFor(),
    focus: () => input.focus(),
    press: key => input.press(key),
    async fill(code) {
      await input.focus();
      await input.press("ControlOrMeta+a");
      await input.evaluate((el, text) => {
        const data = new DataTransfer();
        data.setData("text/plain", text);
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      }, code);
    },
    async inputValue() {
      return input.evaluate(() => {
        const prefix = document.documentElement.hasAttribute("data-friends-pilot")
          ? "iw.friends.practice.v1:" : "interview-workbench:practice:v1:";
        return JSON.parse(localStorage.getItem(prefix + localStorage.getItem(prefix + "last"))).code;
      });
    },
  };
}
