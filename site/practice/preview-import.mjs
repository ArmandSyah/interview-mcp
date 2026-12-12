const coding = "iw.friends.practice.v1:";
const design = "iw.friends.design.v1.";
const offered = "interview-workbench:preview-import-offered:v1";
const codingDraft = /^\d{4}-[a-z0-9-]+\/(python|javascript|typescript)$/;
const designDraft = /^design-[a-z0-9-]+(\.checkpoint\.[a-z0-9-]+)?$/;

function validRecord(key, value) {
  if (key === coding + "last") return codingDraft.test(value);
  try {
    const record = JSON.parse(value);
    if (key === coding + "resume") {
      return typeof record.title === "string" && typeof record.action === "string" &&
        ((record.kind === "coding" && codingDraft.test(record.id + "/" + record.language)) ||
         (record.kind === "design" && /^design-[a-z0-9-]+$/.test(record.id)));
    }
    if (key.startsWith(coding)) return typeof record.code === "string";
    const draft = key.includes(".checkpoint.") ? record.draft : record;
    return Array.isArray(draft.nodes) && Array.isArray(draft.edges) &&
      draft.notes && typeof draft.notes === "object";
  } catch {
    return false;
  }
}

export function hasPreviewDraft(id, language) {
  const name = id + "/" + language;
  if (!codingDraft.test(name)) return false;
  try {
    const key = coding + name;
    const value = localStorage.getItem(key);
    return value !== null && validRecord(key, value);
  } catch {
    return false;
  }
}

export function previewRecords(storage) {
  const records = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    let target;
    if (key?.startsWith(coding)) {
      const name = key.slice(coding.length);
      if (!codingDraft.test(name) && name !== "last" && name !== "resume") continue;
      target = "interview-workbench:practice:v1:" + name;
    } else if (key?.startsWith(design)) {
      const name = key.slice(design.length);
      if (!designDraft.test(name)) continue;
      target = "iw.design.v1." + name;
    } else continue;
    records.push({key, target, value: storage.getItem(key)});
  }
  return records;
}

// Read each destination at copy time. Another tab can save while the dialog is open.
export function importPreview(storage, records) {
  const counts = {copied: 0, conflicts: 0, failed: 0, unchanged: 0};
  for (const {key, target, value} of records) {
    try {
      if (!validRecord(key, value)) {
        counts.failed++;
        continue;
      }
      const current = storage.getItem(target);
      if (current === null) {
        storage.setItem(target, value);
        counts.copied++;
      } else if (current === value) counts.unchanged++;
      else counts.conflicts++;
    } catch {
      counts.failed++;
    }
  }
  return counts;
}

export async function offerPreviewImport(manual = false) {
  let records;
  try {
    records = previewRecords(localStorage);
    if (!records.length) return false;
    if (!manual && localStorage.getItem(offered)) return true;
  } catch {
    return false;
  }

  const dialog = document.createElement("dialog");
  dialog.className = "consent";
  dialog.setAttribute("aria-labelledby", "preview-title");
  dialog.innerHTML = `<h2 id="preview-title">Keep your preview work</h2>
    <p>Copy drafts, design notes, checkpoints, and progress into this app. Your work stays in this browser.</p>
    <p>If the versions differ, the app opens your current work. Select Download preview work to get the earlier version.</p>
    <p role="status"></p>
    <a download="interview-workbench-preview.json">Download preview work</a>
    <form method="dialog" class="actions">
      <button type="button" class="btn" id="import-work">Import preview work</button>
      <button class="btn" type="submit">Not now</button>
    </form>`;
  const backup = Object.fromEntries(records.map(({key, value}) => [key, value]));
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type: "application/json"}));
  dialog.querySelector("a").href = url;
  const copy = dialog.querySelector("#import-work");
  copy.onclick = () => {
    const {copied, conflicts, failed, unchanged} = importPreview(localStorage, records);
    const count = n => n === 1 ? "1 record" : n + " records";
    dialog.querySelector("[role=status]").textContent = [
      `Copied ${count(copied)}.`,
      unchanged ? `${count(unchanged)} already matched.` : "",
      conflicts ? `${count(conflicts)} differed. The app opens your current work. The preview download includes the other version.` : "",
      failed ? `Could not copy ${count(failed)}. Download a copy before you clear site data.` : "Your originals are still available.",
    ].join(" ");
    copy.hidden = true;
    const done = dialog.querySelector("[type=submit]");
    done.textContent = "Continue";
    done.focus();
  };
  document.body.append(dialog);
  dialog.showModal();
  await new Promise(resolve => dialog.addEventListener("close", resolve, {once: true}));
  URL.revokeObjectURL(url);
  dialog.remove();
  try { localStorage.setItem(offered, "1"); } catch { /* Leave the offer available. */ }
  return true;
}
