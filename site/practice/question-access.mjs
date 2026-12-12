// Never cache a Pro response in the public catalog or in local storage.
export async function loadProQuestion(base, kind, id) {
  const { hostedAccount } = await import(new URL("hosted-coach.js", base).href);
  const account = await hostedAccount("interviewEnabled");
  const owner = await account?.identity();
  if (!owner) throw new Error("Sign in from Online interview, then try again. This question requires Pro.");
  const payload = await account.question(kind, id);
  if (!payload || payload.id !== id || owner !== await account.identity())
    throw new Error("This question is unavailable. Check your account and try again.");
  const stop = account.observeIdentity(current => {
    if (current !== owner) location.reload();
  });
  addEventListener("hashchange", stop, {once:true});
  return payload;
}

// A tier change must leave the owner's earlier drafts and results readable.
export function showSavedWork(main, question, kind, error) {
  main.innerHTML = `<section class="library"><h1 tabindex="-1"></h1><p role="status"></p>
    <button class="btn" id="retry">Try again</button> <a href="#library">Return to library</a>
    <div id="saved-work"></div></section>`;
  main.querySelector("h1").textContent = question.title + " · Pro";
  main.querySelector("[role=status]").textContent = error;
  main.querySelector("#retry").onclick = () => location.reload();
  const prefix = kind === "coding" ? "interview-workbench:practice:v1:" + question.id + "/"
    : "iw.design.v1." + question.id;
  try {
    const saved = {};
    for (let i=0; i<localStorage.length; i++) {
      const key = localStorage.key(i);
      if (kind === "coding" ? !key.startsWith(prefix) : key !== prefix && !key.startsWith(prefix + ".checkpoint.")) continue;
      try { saved[key] = JSON.parse(localStorage.getItem(key)); }
      catch { saved[key] = localStorage.getItem(key); }
    }
    if (!Object.keys(saved).length) return;
    const section = main.querySelector("#saved-work");
    section.innerHTML = '<h2>Your saved work</h2><button class="btn">Export saved work</button><pre></pre>';
    const contents = JSON.stringify(saved, null, 2);
    section.querySelector("pre").textContent = contents;
    section.querySelector("button").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([contents], {type:"application/json"}));
      a.download = question.id + "-work.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  } catch {
    main.querySelector("#saved-work").textContent = "Browser storage is unavailable.";
  }
}
