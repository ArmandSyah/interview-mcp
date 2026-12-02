import { lastPractice, languages } from "./state.mjs";

const link = document.querySelector("[data-resume-practice]");
function update() {
  const entry = lastPractice();
  if (!entry || !link || typeof entry.title !== "string") return;
  const design = entry.kind === "design" && /^design-[a-z0-9-]+$/.test(entry.id);
  const coding = entry.kind === "coding" && /^\d{4}-[a-z0-9-]+$/.test(entry.id) && Object.hasOwn(languages, entry.language);
  if (!design && !coding) return;
  const base = new URL(design ? "./design/" : "./", import.meta.url);
  base.hash = entry.id + (coding ? "/" + entry.language : "");
  link.href = base.href;
  link.textContent = "Resume " + entry.title + " · " + (coding ? languages[entry.language][0] + " · " : "") + entry.action + " · Saved in this browser";
  link.hidden = false;
}
window.addEventListener("pageshow", update);
update();
