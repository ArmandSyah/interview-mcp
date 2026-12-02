const providers = {
  chatgpt: "https://chatgpt.com/",
  claude: "https://claude.ai/new",
};
export function providerChatUrl(provider) {
  if (typeof provider !== "string" || !Object.hasOwn(providers, provider))
    throw new Error("Unknown chat provider.");
  return providers[provider];
}
export const excerptLimit = 9000;

function clip(text, limit) {
  return text.length <= limit ? text : text.slice(0, limit - 1) + "…";
}

export function coachExcerpt(context, includeDraft) {
  const content = [
    "Coach me through this interview question. Ask one question or give one hint at a time.",
    "Question: " + clip(context.title, 160),
    clip(context.description, 3500),
  ];
  if (context.language) content.push("Language: " + clip(context.language, 40));
  if (includeDraft)
    content.push(context.draftLabel + ":\n" + clip(context.draft, 4800));
  return clip(content.join("\n\n"), excerptLimit);
}

export function mountProviderChat(container, getContext, actions = {}) {
  const details = document.createElement("details");
  details.className = "provider-chat";
  const summary = document.createElement("summary");
  summary.textContent = "Use ChatGPT or Claude";
  details.append(summary);
  const body = document.createElement("div");
  body.className = "provider-chat-body";
  details.append(body);
  container.append(details);
  details.addEventListener("toggle", () => {
    if (!details.open) {
      body.replaceChildren();
      return;
    }
    const context = getContext();
    body.innerHTML =
      '<p>Continue in a separate chat with your own account. Copy the excerpt, then paste and send it there.</p><label class="provider-draft iw-choice"><input type="checkbox"> <span></span></label><label>Text to copy<textarea readonly rows="5"></textarea></label><div class="provider-controls"><button type="button">Copy excerpt</button></div><p role="status" aria-live="polite"></p>';
    const checkbox = body.querySelector("input");
    const preview = body.querySelector("textarea");
    const controls = body.querySelector(".provider-controls");
    const status = body.querySelector("[role=status]");
    body.querySelector(".provider-draft span").textContent =
      context.draftToggle;
    const update = () => {
      preview.value = coachExcerpt(context, checkbox.checked);
      status.textContent = "";
    };
    checkbox.addEventListener("change", update);
    update();
    controls.querySelector("button").addEventListener("click", async () => {
      try {
        if (actions.copy) await actions.copy(preview.value);
        else await navigator.clipboard.writeText(preview.value);
        status.textContent = "Excerpt copied. Paste it into your chat.";
      } catch {
        preview.focus();
        preview.select();
        status.textContent =
          "Use your system copy command to copy the selected excerpt.";
      }
    });
    for (const [id, name] of [
      ["chatgpt", "ChatGPT"],
      ["claude", "Claude"],
    ]) {
      const link = document.createElement("a");
      link.href = providerChatUrl(id);
      link.textContent = "Continue in " + name;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.referrerPolicy = "no-referrer";
      if (actions.open)
        link.addEventListener("click", async (event) => {
          event.preventDefault();
          try {
            await actions.open(id);
          } catch {
            status.textContent =
              "Could not open " + name + ". The excerpt is still here.";
          }
        });
      controls.append(link);
    }
  });
  return () => details.remove();
}
