// Keep native input, caret, scrolling, clipboard, undo and assistive technology in the textarea.
export function attachSyntaxColors(editor, language) {
  const surface = editor.parentElement;
  const mirror = surface.querySelector("pre");
  let worker;
  try {
    worker = new Worker(new URL("./syntax-worker.js", import.meta.url));
  } catch {
    return;
  }
  let pending = null;
  let painted = null;
  let composing = false;
  let timeout;
  function showColors() {
    const visible = painted !== null && painted === editor.value &&
      !composing && editor.selectionStart === editor.selectionEnd;
    if (visible !== surface.classList.contains("colored")) {
      surface.classList.toggle("colored", visible);
      if (visible) align();
    }
  }
  function align() {
    mirror.style.width = editor.clientWidth + "px";
    mirror.style.height = editor.clientHeight + "px";
    mirror.scrollLeft = editor.scrollLeft;
    mirror.scrollTop = editor.scrollTop;
  }
  function input() {
    showColors();
    if (pending !== null || editor.value === painted || editor.value.length > 100000) return;
    pending = editor.value;
    worker.postMessage({ language, code: pending });
    timeout = setTimeout(dispose, 5000);
  }
  worker.onmessage = ({ data }) => {
    clearTimeout(timeout);
    if (pending === editor.value) {
      // highlight.js escapes source text and adds only its token markup.
      mirror.innerHTML = data + "\n";
      painted = pending;
      align();
    }
    pending = null;
    input();
  };
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  editor.addEventListener("input", input, options);
  editor.addEventListener("scroll", align, options);
  editor.addEventListener("select", showColors, options);
  document.addEventListener("selectionchange", showColors, options);
  editor.addEventListener("selectionchange", showColors, options);
  editor.addEventListener("compositionstart", () => { composing = true; showColors(); }, options);
  editor.addEventListener("compositionend", () => { composing = false; input(); }, options);
  const resize = new ResizeObserver(align);
  resize.observe(editor);
  function dispose() {
    clearTimeout(timeout);
    listeners.abort();
    resize.disconnect();
    worker.terminate();
    surface.classList.remove("colored");
  }
  worker.onerror = dispose;
  input();
  return dispose;
}
