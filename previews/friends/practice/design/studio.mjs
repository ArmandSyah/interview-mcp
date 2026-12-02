// practice/state.mjs
var pilot = globalThis.document?.documentElement.hasAttribute("data-friends-pilot");
var languages = {
  python: ["Python", "py"],
  cpp: ["C++", "cpp"],
  go: ["Go", "go"],
  java: ["Java", "java"],
  csharp: ["C#", "cs"],
  rust: ["Rust", "rs"],
  javascript: ["JavaScript", "js"],
  typescript: ["TypeScript", "ts"]
};
if (pilot) for (const id of ["cpp", "go", "java", "csharp", "rust"]) delete languages[id];
var prefix = pilot ? "iw.friends.practice.v1:" : "interview-workbench:practice:v1:";
var memory = /* @__PURE__ */ new Map();
var durable = true;
function write(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem(prefix + key, value);
  } catch {
    durable = false;
  }
}
function rememberPractice(entry) {
  write("resume", JSON.stringify(entry));
}

// practice/provider-chat.mjs
var providers = {
  chatgpt: "https://chatgpt.com/",
  claude: "https://claude.ai/new"
};
function providerChatUrl(provider) {
  if (typeof provider !== "string" || !Object.hasOwn(providers, provider))
    throw new Error("Unknown chat provider.");
  return providers[provider];
}
var excerptLimit = 9e3;
function clip(text, limit) {
  return text.length <= limit ? text : text.slice(0, limit - 1) + "\u2026";
}
function coachExcerpt(context, includeDraft) {
  const content = [
    "Coach me through this interview question. Ask one question or give one hint at a time.",
    "Question: " + clip(context.title, 160),
    clip(context.description, 3500)
  ];
  if (context.language) content.push("Language: " + clip(context.language, 40));
  if (includeDraft)
    content.push(context.draftLabel + ":\n" + clip(context.draft, 4800));
  return clip(content.join("\n\n"), excerptLimit);
}
function mountProviderChat(container, getContext, actions = {}) {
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
    body.innerHTML = '<p>Continue in a separate chat with your own account. Copy the excerpt, then paste and send it there.</p><label class="provider-draft iw-choice"><input type="checkbox"> <span></span></label><label>Text to copy<textarea readonly rows="5"></textarea></label><div class="provider-controls"><button type="button">Copy excerpt</button></div><p role="status" aria-live="polite"></p>';
    const checkbox = body.querySelector("input");
    const preview = body.querySelector("textarea");
    const controls = body.querySelector(".provider-controls");
    const status = body.querySelector("[role=status]");
    body.querySelector(".provider-draft span").textContent = context.draftToggle;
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
        status.textContent = "Use your system copy command to copy the selected excerpt.";
      }
    });
    for (const [id, name] of [
      ["chatgpt", "ChatGPT"],
      ["claude", "Claude"]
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
            status.textContent = "Could not open " + name + ". The excerpt is still here.";
          }
        });
      controls.append(link);
    }
  });
  return () => details.remove();
}

// ../supabase/functions/_shared/design-requirements.mjs
var units = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
var tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
var cardinals = Object.fromEntries([
  ...units.map((word, index) => [word, index]),
  ...tens.map((word, index) => [word, (index + 2) * 10])
]);
var written = `(?:(?:${tens.join("|")})(?:[- ](?:${units.slice(1, 10).join("|")}))?|${units.join("|")})`;
var number = String.raw`(?:\d+(?:,\d{3})*(?:\.\d+)?|${written})(?:\s+(?:thousand|million|billion))?`;
var perTime = String.raw`(?:\/\s*|\s+(?:per|a|each|every)\s+)(seconds?|secs?|s|minutes?|mins?|min|hours?|hrs?|h|days?|d)\b`;
var rates = new RegExp(
  String.raw`\b(${number})\s+(?:API\s+)?((?:(?!(?:per|for|a|each|every)\b)[a-z]+\s+){0,2}[a-z]+)(?:\s+(?:per|for each|for every)\s+(?:account|customer|user|tenant))?${perTime}`,
  "gi"
);
var shortRates = new RegExp(
  String.raw`\b(${number})\s*(rps|rpm|qps|reqs?\s*\/\s*(?:s|sec|min))\b`,
  "gi"
);
var counts = new RegExp(
  String.raw`\b(${number})\s+(?:(?:API|active|new|concurrent|enrolled|supported|cached|edge|daily)\s+)?([a-z]+s)\b`,
  "gi"
);
var sizes = new RegExp(String.raw`\b(${number})\s*(KB|MB|GB|TB)\b`, "gi");
var seconds = {
  s: 1,
  sec: 1,
  second: 1,
  min: 60,
  minute: 60,
  h: 3600,
  hr: 3600,
  hour: 3600,
  d: 86400,
  day: 86400
};
var scales = { thousand: 1e3, million: 1e6, billion: 1e9 };
var stopNouns = /* @__PURE__ */ new Set([
  "seconds",
  "minutes",
  "hours",
  "days",
  "milliseconds",
  "times",
  "requests"
]);
function numeric(text) {
  const parts = text.toLowerCase().replaceAll(",", "").split(/[-\s]+/);
  const scale = Object.hasOwn(scales, parts.at(-1)) ? scales[parts.pop()] : 1;
  return parts.reduce((sum, part) => sum + (cardinals[part] ?? Number(part)), 0) * scale;
}
function measures(sentence) {
  const result = [];
  for (const [phrase, value, subject, unit] of sentence.matchAll(rates)) {
    result.push({
      key: "rate " + subject.toLowerCase().replace(/s$/, ""),
      phrase,
      value: numeric(value) / seconds[unit.toLowerCase().replace(/s$/, "") || "s"]
    });
  }
  for (const [phrase, value, unit] of sentence.matchAll(shortRates)) {
    result.push({
      key: unit.toLowerCase() === "qps" ? "rate query" : "rate request",
      phrase,
      value: numeric(value) / (/rpm|min/i.test(unit) ? 60 : 1)
    });
  }
  if (/\b(quota|limit|allow|cap)\b/i.test(sentence)) {
    const bare = new RegExp(String.raw`\b(${number})\s*\/\s*(s|sec|min|h)\b`, "gi");
    for (const [phrase, value, unit] of sentence.matchAll(bare)) {
      result.push({
        key: "rate request",
        phrase,
        value: numeric(value) / seconds[unit.toLowerCase()]
      });
    }
  }
  for (const match of sentence.matchAll(counts)) {
    const [phrase, value, noun] = match;
    if (stopNouns.has(noun.toLowerCase()) || result.some((item) => item.phrase.startsWith(phrase))) continue;
    const following = sentence.slice(match.index + phrase.length).match(/^\s+and\s+(.+)/i);
    const nextRate = following && [...following[1].matchAll(rates)][0];
    if (nextRate?.index === 0) {
      const unit = nextRate[3].toLowerCase().replace(/s$/, "") || "s";
      result.push({
        key: "rate " + noun.toLowerCase().replace(/s$/, ""),
        phrase: phrase + " per " + unit,
        value: numeric(value) / seconds[unit]
      });
    } else {
      result.push({ key: "count " + noun.toLowerCase(), phrase, value: numeric(value) });
    }
  }
  for (const match of sentence.matchAll(sizes)) {
    const [phrase, value, unit] = match;
    const prefix2 = sentence.slice(0, match.index).split(/[,;]|\band\b/i).at(-1);
    const role = /\b(maximum|max|largest|up to|size limit)\b/i.test(prefix2) ? "maximum" : /\b(average|mean)\b/i.test(prefix2) ? "average" : void 0;
    if (role) {
      result.push({
        key: role + " size",
        phrase,
        value: numeric(value) * 1e3 ** ["kb", "mb", "gb", "tb"].indexOf(unit.toLowerCase())
      });
    }
  }
  return result;
}
var split = (text) => (text || "").split(/(?<!e\.g\.)(?<=[.!?])\s+|\n+/i).filter(Boolean);
var ignore = new Set(
  "the and for that this with when each from must should service system design which your will support allow scope requirement expect would".split(" ")
);
function terms(s) {
  return new Set(
    (s.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !ignore.has(w)).map(
      (w) => w.replace(/(?:ing|ed|s)$/, "")
    )
  );
}
function fitsBound(prefix2, expected, proposed) {
  if (/(?:\b(?:up to|at most|no more than|within|maximum of)|<=|≤)$/i.test(prefix2)) {
    return proposed <= expected;
  }
  if (/(?:\b(?:under|less than|fewer than)|<)$/i.test(prefix2)) return proposed < expected;
  if (/(?:\b(?:at least|no fewer than|minimum of)|>=|≥)$/i.test(prefix2)) {
    return proposed >= expected;
  }
  if (/(?:\b(?:over|more than|greater than)|>)$/i.test(prefix2)) return proposed > expected;
  return false;
}
function satisfiesBound(fact, value) {
  const index = fact.statement.toLowerCase().indexOf(fact.phrase.toLowerCase());
  if (index < 0) return false;
  const prefix2 = fact.statement.slice(0, index).trimEnd();
  return fitsBound(prefix2, fact.value, value);
}
var quantities = new RegExp(String.raw`\b${number}\b`, "gi");
function numberedSentence(sentence) {
  const numbers = [...sentence.matchAll(quantities)];
  const wording = sentence.toLowerCase().replace(quantities, "#").replace(/^(?:i|we) (?:would |will |plan to |assume (?:that )?|propose (?:that )?)?/, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ").trim();
  return { sentence, wording, numbers };
}
function changedRestatement(sentence, statements) {
  const offered = numberedSentence(sentence);
  if (!offered.numbers.length) return null;
  const matches = statements.filter((fact2) => fact2.wording === offered.wording);
  if (matches.length !== 1) return null;
  const fact = matches[0];
  const changes = fact.numbers.flatMap(
    ([value], index2) => numeric(value) !== numeric(offered.numbers[index2][0]) ? [index2] : []
  );
  if (changes.length !== 1) return null;
  const index = changes[0], original = fact.numbers[index], proposed = offered.numbers[index][0];
  if (fitsBound(
    fact.sentence.slice(0, original.index).trimEnd(),
    numeric(original[0]),
    numeric(proposed)
  )) return null;
  return {
    observation: fact.sentence,
    question: "You used " + proposed + " where the question specifies " + original[0] + ". How would your design meet the stated requirement?"
  };
}
function designRequirementFeedback(question, answer) {
  if (!question || !answer?.trim()) return null;
  const statements = [
    ...split((question.brief_md || "").split(/\n\s*\n/)[0]),
    ...(question.requirements || []).flatMap(split),
    ...(question.constraints || []).flatMap(split)
  ];
  const expected = statements.flatMap(
    (statement) => measures(statement).map((item) => ({ ...item, statement }))
  );
  const numbered = [...new Set(statements)].map(numberedSentence);
  for (const original of split(answer)) {
    const sentence = original.replace(/^(?:instead of|rather than) [^,]+,\s*/i, "").split(/\s+(?:instead of|rather than)\s+|,\s*not\s+/i)[0];
    if (/\b(?:for example|suppose|testing|load test)\b|\be\.g\./i.test(sentence)) continue;
    const restatement = changedRestatement(sentence, numbered);
    if (restatement) return restatement;
    if (/\b(?:instead of|rather than|not|never|if)\b/i.test(sentence)) continue;
    const localScope = sentence.match(
      /\b(?:per|on each|for each) (?:shard|worker|server|replica|node|partition|region)\b/i
    );
    for (const offer of measures(sentence)) {
      const matches = expected.filter((item) => item.key === offer.key);
      if (localScope) {
        const shared = matches.find(
          (fact2) => fact2.key.startsWith("rate ") && /\b(?:across all|collectively|in total|combined)\b/i.test(fact2.statement)
        );
        if (shared && offer.value >= shared.value && !/\b(?:share[ds]?|globally|aggregate|combined|across all)\b/i.test(sentence)) {
          return {
            observation: shared.statement,
            question: "You used " + offer.phrase + " " + localScope[0] + ". How will you enforce the shared limit across the whole service?"
          };
        }
        continue;
      }
      if (!matches.length || matches.some(
        (item) => Math.abs(item.value - offer.value) < 1e-9 || satisfiesBound(item, offer.value)
      )) continue;
      if (!matches.every((item) => item.value === matches[0].value)) continue;
      const fact = matches[0];
      return {
        observation: fact.statement,
        question: "You used " + offer.phrase + ". How would your design work with " + fact.phrase + "?"
      };
    }
  }
  for (const statement of statements) {
    const excluded = statement.match(/^(.+?) (?:is|are) (?:outside|out of) (?:the )?scope\b/i);
    if (!excluded) continue;
    const features = terms(excluded[1]);
    for (const sentence of split(answer)) {
      if (/\b(?:not|no|avoid|exclude|defer|outside|out of|without)\b/i.test(sentence)) continue;
      if (!/\b(?:add|use|rank|include|show|build|support|implement)\b/i.test(sentence)) continue;
      if ([...terms(sentence)].some((term) => features.has(term))) {
        return {
          observation: statement,
          question: "Would this feature change the scope? How would you meet the original requirement?"
        };
      }
    }
  }
  for (const sentence of split(answer)) {
    if (!/\b(?:out of scope|outside (?:our |the )?scope|will not support|won't support|leave out|defer|ignore|omit)\b/i.test(sentence)) continue;
    const candidate = terms(sentence);
    const ranked = (question.requirements || []).map((requirement) => ({
      requirement,
      shared: [...terms(requirement)].filter((term) => candidate.has(term)).length
    })).sort((a, b) => b.shared - a.shared);
    if (ranked[0]?.shared >= 2 && ranked[0].shared > (ranked[1]?.shared ?? 0)) {
      return {
        observation: ranked[0].requirement,
        question: "Which part would you still support, and which part would you ask the interviewer to change?"
      };
    }
  }
  return null;
}

// ../shared/design/interview-checks.json
var interview_checks_default = {
  "design-abuse-report-triage": {
    decision: "A coordinated group files thousands of reports on one legitimate post. How will reviewers still find lower-volume urgent cases?",
    consequence: "Group duplicate allegations and prioritize severity plus independent evidence. Reserve review capacity for low-ranked samples to estimate what the queue misses.",
    scenario: "How do coordinated submissions affect queue order without forcing automatic removal?",
    revision: "42e95cc67d3230fe3e0ef283f839c62843ed008f5581c3a91bd282ba4f12f990"
  },
  "design-ad-frequency": {
    decision: "A television receives the last display permit and loses its connection before sending a receipt. When can a phone display another ad?",
    consequence: "A missing receipt leaves a possible display anywhere in the permit interval. Hold that slot until a full cap window passes after the last permitted display.",
    scenario: "A player goes offline before reporting whether it displayed the third ad. When can you safely award another permit?",
    revision: "f869136f3218417e503f67545e0674a3f0a60acaa590ff8780c8a509acc42f39"
  },
  "design-airport-gates": {
    decision: "Two planners assign different arriving flights to the same occupied gate. Which assignment reaches ground staff?",
    consequence: "Conditionally commit the plan against live occupancy and conflicting intervals. Publish its revision so a crew can detect stale instructions before moving an aircraft.",
    scenario: "Two planners choose the same standby gate during a storm. How does each planner learn the result?",
    revision: "5a094339d8da45d7a83fbe5590dc7f2bd932143b980d250507bdfe97aed6dd9c"
  },
  "design-analytics-ingest": {
    decision: "A device timestamps a click one day in the future. Which window should report it?",
    consequence: "Record ingestion time alongside event time. Quarantine or apply a stated skew policy before placing the event in a finalized business window.",
    scenario: "A phone clock is a day ahead. Where does its event go?",
    revision: "3384dc228e6939c545b51be4cfe790f24528086bd87cd2788f0e717958b42e39"
  },
  "design-annotation-revisions": {
    decision: "An edited article contains two copies of the quoted sentence. Where should its old discussion appear?",
    consequence: "Anchor the comment to text identity, location and surrounding context. Ask for reattachment when several targets remain equally plausible.",
    scenario: "Two identical paragraphs contain the same sentence. Which one receives the old comment?",
    revision: "b13601a88e23ac1f024491788c3c9db3137fabdfbf45fa3c8b0186135c616ad6"
  },
  "design-appointments": {
    decision: "Cleaning time increases after patients have booked adjacent visits. Which visits can the scheduler still offer?",
    consequence: "Recalculate future room availability using the new buffer. Flag existing conflicts for staff and preserve booked visits until an explicit change is agreed.",
    scenario: "A clinic increases its cleaning interval after a busy day. How do future suggestions change?",
    revision: "5b74514300cf892ef9220a4f8ee7190f8c9211ffdd489d89153e6ee317eec5a3"
  },
  "design-audit-trail": {
    decision: "A privileged operator disputes an earlier event. Which evidence can an independent reviewer verify?",
    consequence: "Periodically anchor signed log digests outside the operator\u2019s control. Verify inclusion and continuity against a trusted checkpoint to expose later rewrites.",
    scenario: "An administrator tries to remove their own event. What can an independent auditor verify?",
    revision: "9506b3be1c003b4802edb0bff87a968b61116ac784ad0cd2b6abe8d1dc676615"
  },
  "design-autocomplete": {
    decision: "A trending prefix briefly receives half the traffic. How will a cache serve it while suggestions change?",
    consequence: "Cache a prefix against an index version. Switching versions lets a region serve a complete old or new top list during refresh.",
    scenario: "One short prefix receives half of all traffic. What can each region cache?",
    revision: "259b03ef20d987608f305efbb17f522b21f9122d51fa2550cab3b74d0ce78c8e"
  },
  "design-backup-restore": {
    decision: "A restore target lies beyond a missing journal segment. Which recovery time can the operator honestly promise?",
    consequence: "Replay from a verified base only through a continuous sequence. A later independent complete snapshot can establish another valid recovery interval.",
    scenario: "One log segment between two snapshots is missing. Which recovery points remain possible?",
    revision: "014a11cbf9f51c112dc571b2b3bc32f8ed07a43aebb226a1b33d3e54546fc3fe"
  },
  "design-baggage-custody": {
    decision: "A delayed scan arrives after its printed tag number has been reassigned. Which bag gets the scan?",
    consequence: "Combine the tag with journey identity and the assignment interval. Hold ambiguous scans for reconciliation instead of attributing them by arrival date.",
    scenario: "The same printed tag number is reused next month. Which trip receives the late scan?",
    revision: "92de31515c5ebb40583f44b58dc9f1ca0b8166487961fe3feeedeec3fe71092f"
  },
  "design-bike-lane-sensors": {
    decision: "A counter resends three hours of readings after a battery change. How can you accept genuine new counts?",
    consequence: "Use device identity, boot epoch and sequence to identify each reading. Deduplicate repeats within one epoch while admitting the new sequence after replacement.",
    scenario: "A sensor repeatedly reconnects and sends its last three hours again. How do you recognize duplicates?",
    revision: "05d06dc4d64a3f0c4814e0b60c896e9517c6e92fe4d738159ed85f3bcaae1800"
  },
  "design-bike-rentals": {
    decision: "The dock restarts after opening a lock. How can the operator tell whether another customer may rent that bike?",
    consequence: "A durable unlock command ID and observed dock state let the station reconcile the rental. Keep an uncertain bike unavailable until its state is confirmed.",
    scenario: "The lock opens, but the station restarts before it sends confirmation. Which evidence survives?",
    revision: "7d5ac88b1a4af8c5c8ab9888db11f73affaf4c171d8df91b9f558b64188e8203"
  },
  "design-blob-dedup": {
    decision: "Two writers finish uploading identical content at the same time. Which records should remain after cleanup?",
    consequence: "Verify both digests, claim one immutable blob and attach each owner\u2019s reference. Reclamation waits until no live references remain.",
    scenario: "Two uploads finish at the same time with the same digest. What is saved?",
    revision: "ffebbab86a3d5d28ad1f6ba8dfc03050a15bb8beb2dd4ce1c16a11f4f99bef5a"
  },
  "design-build-cache": {
    decision: "Two builds use identical source but different compiler flags. What should the cache consider before sharing a binary?",
    consequence: "Include toolchain and relevant flags in the build key. An undeclared input makes the output unsafe to reuse across builds until it is captured.",
    scenario: "A build script reads an undeclared environment variable. What determines whether the output is safe to share?",
    revision: "165ea4e967b714c1e60508623be4044fc994272cb524b2084d240b867521be52"
  },
  "design-calendar-availability": {
    decision: "A recurring 9 a.m. appointment spans a daylight-saving change. Which times should another region see?",
    consequence: "Expand each occurrence in its named local time zone, then convert that occurrence to UTC. Repeating a fixed UTC offset shifts local meetings.",
    scenario: "A meeting repeats at 9 a.m. local time across a clock change. How do you derive intervals?",
    revision: "be138d670b0833a425ba9305777cfee059b84e2cfc1d5efa414c8c129c2fed76"
  },
  "design-cdn-purge": {
    decision: "A cache reboots from yesterday\u2019s image after today\u2019s purge. How can it decide whether to serve an old object?",
    consequence: "Restore the invalidation watermark or refresh it from an authority before serving. Drop entries whose generation precedes the relevant purge.",
    scenario: "A cache restarts from a snapshot made before the purge. When can it serve traffic?",
    revision: "0457505969b4761dc842c348ed1a378f11180c35c1bd18fa31320f26da7a7fb4"
  },
  "design-certificate-issuance": {
    decision: "Two callers request certificates for one name using different public keys. Which certificate can each collect?",
    consequence: "Bind issuance and retrieval to the authorized account, order and key fingerprint. Domain equality alone cannot identify the correct order.",
    scenario: "Two clients submit requests with different keys for the same domain. What can each retrieve?",
    revision: "e436c89d4e939037d25a8e44c537f7f73e23e10b5b19fcdcaf6229a523b3f7b3"
  },
  "design-change-data-capture": {
    decision: "A subscriber requests changes older than the retained log. How will it resume without omitting writes?",
    consequence: "Take a consistent snapshot with a known log position. Apply subsequent records from that position and deduplicate on replay.",
    scenario: "A reader falls three days behind. How does it recover?",
    revision: "8ae9cee79e91646d1073bc08b6616618bd47b98fc35f6bc9e8b9889dd8a45029"
  },
  "design-charger-network": {
    decision: "A charger reboots halfway through a paid session and its meter resets. How much energy can the invoice support?",
    consequence: "Calculate differences within each uninterrupted meter epoch. Reconcile the missing interval from trustworthy records or flag that portion for review.",
    scenario: "A charger reboots and its reported cumulative meter drops to zero. How do you determine the bill?",
    revision: "b798154675a98be9263f377e93f879322b76b769fdef24d6c7a08dec9a1cc42c"
  },
  "design-chat": {
    decision: "One group reaches a thousand messages each second. How will readers agree on order as the service adds workers?",
    consequence: "A conversation sequencer can assign a position before fan-out. Parallel delivery can scale independently, but the sequencer must sustain that group\u2019s entire accepted write rate.",
    scenario: "The largest group sends 1,000 messages per second. Where does ordering limit throughput?",
    revision: "41ef8042b4b1f967e0d6c8200e0c2b03d3c4781a56414c134efc21709e8b3b8d"
  },
  "design-classroom-seating": {
    decision: "A student needs an accessible seat after rooms were published. How will you choose which assignments to change?",
    consequence: "Fix valid assignments where possible and solve the affected seats against hard accommodation constraints. Publish a revision and notify the students whose seats moved.",
    scenario: "A student's accommodation changes after publication. Which other seats must change?",
    revision: "1b594714e33a8a1ef51d4120f9bce5a51bd98837c47b10a8a4360475a01083c1"
  },
  "design-cluster-autoscaling": {
    decision: "A queued job requests a GPU in a zone whose allocation is exhausted. What change can actually start it?",
    consequence: "Check hardware, quota, zone and placement constraints before requesting nodes. Offer another eligible zone or report the unsatisfied constraint.",
    scenario: "A workload needs a GPU in a zone with no remaining quota. Which action can help?",
    revision: "0645761e6d395b40c9ca0dd13aa46fa096998c81030f2c21ed98067b17cc3a50"
  },
  "design-code-search": {
    decision: "A branch is force-pushed while a user pages through search results. Which commit do the matches describe?",
    consequence: "Bind the query to an indexed commit and label it. Build the new branch index separately so old and new commit matches cannot mix silently.",
    scenario: "A team force-pushes a branch. Which matches still belong to that branch?",
    revision: "09564d5700150c9d5cc2bd97d43db028aecbe2108d9a25ca8524395258a40679"
  },
  "design-cold-chain": {
    decision: "A corrected low reading splits a shipment\u2019s documented warm interval. How should the recipient learn that its duration changed?",
    consequence: "Recompute the continuous interval from versioned readings and issue a correction tied to the earlier report. Retain both reports and their supporting data.",
    scenario: "A delayed correction replaces a high reading with a low reading inside a previously confirmed 12-minute excursion. What changes in a report already sent?",
    revision: "c002905a3d6a0541227c4b96689edea3b0a9247c63519363e3b4b2ea24d18055"
  },
  "design-cold-start-recommendations": {
    decision: "A listener skips three tracks but never sees the next seven recommendations. What feedback should ranking record?",
    consequence: "Link each skip to a played or displayed track. Treat undisplayed recommendations as unknown and reserve some eligible exposure for new music.",
    scenario: "The listener skips the first five tracks without scrolling further. Which tracks did they reject?",
    revision: "e2aab76aabe849cd93a733adfd0c4e2df34dc491d0bbcfb4b4d9011f6e7829d9"
  },
  "design-collaborative-text": {
    decision: "A device rejoins after the editor compacted its change log. How will it recover its unsent edits?",
    consequence: "Restore a current snapshot and retain the identity or mapping required to reconcile pending operations. Surface a conflict when that mapping no longer exists.",
    scenario: "A client reconnects with operations based on yesterday's document. What state must remain available?",
    revision: "31ed1aa92984c42489c306c9d4003895f94e57c1bbcad359d3fc8338a8be3f78"
  },
  "design-community-grants": {
    decision: "A resident changes their ballot from two devices. Which choices enter the count?",
    consequence: "Serialize accepted replacements for that resident and election. A receipt identifies the accepted ballot version used in the closing snapshot.",
    scenario: "Two devices submit different replacements for one resident. Which receipt describes their current ballot?",
    revision: "910acb75840c42bda4dedb5fd6faab4ce80d3826ce0dcaf350ccaafdeb25c6bc"
  },
  "design-container-registry": {
    decision: "A large layer upload stops after two gigabytes. Which bytes can the client safely skip?",
    consequence: "Return the durable offset for the upload session. Verify the complete blob digest before making the layer available to manifests.",
    scenario: "A build loses its connection halfway through a 4 GB layer. How does it resume?",
    revision: "447216379488831dd566ae4a1404981c1e527acdc27f88922223a10d1c5831cd"
  },
  "design-coupon-campaign": {
    decision: "A cart falls below the coupon minimum while its payment authorization is outstanding. What may the customer be charged?",
    consequence: "Bind the quote to the cart version and reserve its winning discount. A higher payable price requires approval after recalculation and payment reconciliation.",
    scenario: "The cart drops below the coupon's required $40 subtotal during payment. Which amount can settle?",
    revision: "4f4cc7aaa123afd52d367c0b8263cd3187d2f88f1bc10d8b967e3870efdbd5fe"
  },
  "design-course-prerequisites": {
    decision: "A grade correction arrives after a student enrolls in the next course. Who decides whether enrollment stands?",
    consequence: "Pin the rule and evidence used for admission. Evaluate the correction under an explicit review policy and retain the reason for any enrollment change.",
    scenario: "A transcript correction removes a passing grade after enrollment. What does the student see?",
    revision: "7bec821d0ce080a7a199e144ded65655f406f5b7c0e69bcdddf83ed96a7261b9"
  },
  "design-data-backfills": {
    decision: "A replacement dataset finishes all but seven partitions. What can a reader query at that moment?",
    consequence: "Keep readers on the last complete release until the new manifest includes every required partition. Retry only the failed units against pinned inputs.",
    scenario: "Seven partitions fail after the other workers finish. What can users read?",
    revision: "198aa484b36dbf9d5f9462263300ca4576f90d9278a806563a04e5318c401d2c"
  },
  "design-data-erasure": {
    decision: "One storage owner cannot confirm deletion before the deadline. What may the service tell the requester?",
    consequence: "Track acknowledgments per destination and disclose the pending owner. Prevent downstream recreation by propagating the deletion identity during replay.",
    scenario: "A storage owner is unavailable for four days. What status does the user see?",
    revision: "f51f0b5e3f01aa3eacef4e4185806581131b539c0f0de63628d168a833fc1281"
  },
  "design-data-lineage": {
    decision: "A dataset appears before its job reports the input versions. What should its lineage diagram say?",
    consequence: "Record the output identity immediately and mark the missing input evidence. Reconcile it from trusted execution records when they arrive.",
    scenario: "A job publishes output but fails to report its inputs. How do you show that gap?",
    revision: "e8ec8274e57a1a1718594189a8df5ff03e03116e177ed0856d0d3e7213c883f1"
  },
  "design-database-resharding": {
    decision: "A partition copy restarts after writes continued on the old shard. How will the new shard catch up?",
    consequence: "Resume from the recorded snapshot boundary and apply changes through a verified cutover position. Move write ownership only after the target reaches that position.",
    scenario: "A copy worker restarts after six hours. Where does it resume?",
    revision: "6ec4ba635df32200090ee9c4b30ff9b508f8bc3ac064885ce2ddd9048470cd8c"
  },
  "design-dataset-versions": {
    decision: "A publisher stops after uploading nine of ten shards. Which version should the dataset URL resolve to?",
    consequence: "Keep the previous manifest active. Verify all new shards before atomically binding the public version to the new manifest.",
    scenario: "A publisher crashes before the final shard arrives. Can a reader open that revision?",
    revision: "f216cfa0d7cfa972df46ed6b7672852e27f46225f73c88cf075777bec28d1849"
  },
  "design-device-configuration": {
    decision: "A device returns after a rollback with the faulty configuration cached. What sequence should it apply?",
    consequence: "Publish rollback as a newer desired-state generation pointing to known-good settings. The device can accept the higher generation despite the older payload.",
    scenario: "A device reconnects after a rollback. It has cached the withdrawn version. What does it apply?",
    revision: "71994aea05d722efa9ff13032bad1061bc8af091eb03611789972382a742bd9b"
  },
  "design-device-firmware": {
    decision: "A rollout reports successful installation, then restart rates climb. Which devices receive the next wave?",
    consequence: "Compare health during a post-install observation window. A breached threshold pauses new waves while healthy devices retain their last approved release.",
    scenario: "A bad version reports success but reboots every hour. How do you detect the problem and stop expansion?",
    revision: "bfac072806f20b8e1d24d7fae380e244bc1d8ee4f106ad3143fb528c3781e261"
  },
  "design-digital-gifts": {
    decision: "The sender corrects an email address after issuing a gift link. What happens if both recipients click?",
    consequence: "Give the unclaimed gift one current invitation generation. Atomically consume that generation during redemption and reject a replaced invitation.",
    scenario: "The buyer changes the address after the first email arrives. Which link can still be used?",
    revision: "0e06e312b292e49ee7adc8f165d19b27b47d6393244f3bf9e5ba94024b6a2e32"
  },
  "design-distributed-cron": {
    decision: "An hour repeats during the autumn clock change. Which execution key distinguishes the two possible scheduled runs?",
    consequence: "Define the schedule\u2019s time-zone policy and map each permitted occurrence to a unique key. Use that key to deduplicate scheduler retries.",
    scenario: "A local clock hour occurs twice during a time change. How many reports run?",
    revision: "22b18e1fab4d52f5a4ca1fcfaf304480f9eb68fcd70d1d8ae7f168f0cb2b9370"
  },
  "design-distributed-id": {
    decision: "A tablet\u2019s clock moves backward while it creates records offline. What keeps the next ID unique?",
    consequence: "Combine a unique device namespace with a durable monotonic counter or logical clock. Preserve counter state across restarts and handle a reset as a new namespace.",
    scenario: "A tablet clock moves backward during a shift. Which ID comes next?",
    revision: "1f7c4ce823278dcdffbc35d504399d6c1ab00e3263f87264edb596bb62a94035"
  },
  "design-distributed-tracing": {
    decision: "A child span reports failure after the parent appeared healthy. Which evidence remains available for diagnosis?",
    consequence: "Buffer candidate traces through a defined decision interval or retain a sampled parent summary. Publish the late arrival policy and mark missing spans explicitly.",
    scenario: "An early span looks successful but a late child reports an error. Can you still show the parent?",
    revision: "1c4680e4b9518b460ab6ceb1c18a4d733a516b9336a9f5d631ae35f8e532d3b4"
  },
  "design-dns-resolver": {
    decision: "A widely used DNS entry expires on every resolver at once. How can the origin absorb the refresh?",
    consequence: "Coalesce concurrent refreshes by key and distribute refresh timing within allowed bounds. Serve stale data only under an explicit policy with a deadline.",
    scenario: "A popular record expires across the fleet at once. What keeps refreshes bounded?",
    revision: "e9813212db043bae2026472eb16de910147db3ff3c5f50f76b50ee6985478baa"
  },
  "design-edge-routing": {
    decision: "Routers still send yesterday\u2019s load share to a region that just lost capacity. Where should overload be stopped?",
    consequence: "Use local admission limits at the affected region while routing weights converge. Reserve headroom elsewhere and bound retries to avoid amplifying the surge.",
    scenario: "A region withdraws 40% of its capacity while every router still sees the old report. What absorbs the burst?",
    revision: "4b96ea7037b5697556d6b4cb1e639b7b2efaa35abab041ea95e86cacc83a63e3"
  },
  "design-electric-demand": {
    decision: "A neighborhood disconnects after promising a reduction. How much reduction can the operator count as delivered?",
    consequence: "Track commitments separately from metered use. Compare observed use with the agreed baseline and report uncertainty when telemetry is missing.",
    scenario: "Half of one neighborhood disconnects after accepting. How do you avoid treating the old commitment as verified performance?",
    revision: "09b4914a5885aea9c474e08606feebbc3a64e42fb54adeaf7fc5f793a09f1622"
  },
  "design-electric-metering": {
    decision: "The old meter ends at 9,800 units and its replacement starts at 5. Which readings belong in the period total?",
    consequence: "Keep meter identity and installation intervals. Add consumption calculated within each meter\u2019s own interval and reconcile any gap separately.",
    scenario: "A meter replacement resets the cumulative value to zero. How do you calculate a valid interval?",
    revision: "a960cc666c0dcd4f9017a4cc84fd292eda013525769287161f306675fde1e134"
  },
  "design-elevator-dispatch": {
    decision: "A car carrying passengers loses contact. Which requests can another car serve?",
    consequence: "Reassign waiting hall calls after the loss threshold. The original car retains responsibility for onboard passengers through its independent safety controller.",
    scenario: "A car stops reporting its position during the morning rush. Which assignments can be moved?",
    revision: "3b857d2f9e392719e79703c08822c54f7d3f22d62defd0085b8cdb0de5d47c76"
  },
  "design-erasure-repair": {
    decision: "An old storage rack rejoins after its fragment was rebuilt elsewhere. Which copy counts toward durability?",
    consequence: "Use the committed stripe generation and repair manifest to identify live fragments. Verify placement before counting the returning copy or deleting the replacement.",
    scenario: "A rack returns after a replacement was written in another rack. Which fragment becomes authoritative?",
    revision: "ca27f9f860562ba0e5b9c7c56f11f2deba9451c254c01af123c9d1fe2625980f"
  },
  "design-event-admission": {
    decision: "Two disconnected entrances scan copies of one ticket. What admission guarantee can the venue offer?",
    consequence: "Assign each ticket to a single offline gate or require shared confirmation. Independent offline gates accepting every ticket cannot guarantee single admission.",
    scenario: "Two screenshots of one ticket arrive at isolated gates. Which gate can admit the guest under your policy?",
    revision: "9ea7e0ed32affdea90505af8fb9937040b412fda410fb88db9225e40591055c3"
  },
  "design-experiment-allocation": {
    decision: "A visitor sees control while anonymous and then signs in to an account assigned treatment. Which exposure enters the analysis?",
    consequence: "Choose an assignment unit and record actual exposures with timestamps. Flag identity conflicts or mixed exposure under the predeclared analysis rule.",
    scenario: "A visitor signs in after seeing the control screen anonymously. Which unit is in the analysis?",
    revision: "37d343472d75b2386cdd8083510af90ffa1bee1106ee9d44ac232cf83f51d33b"
  },
  "design-fare-capping": {
    decision: "Two readers both send transaction number 17. Which journeys should affect the rider\u2019s daily cap?",
    consequence: "Scope transaction numbers to reader identity and reset epoch. Deduplicate each tap before recalculating the rider\u2019s cap in service-day order.",
    scenario: "Two readers assign the same local sequence number. How do records stay distinct?",
    revision: "00050bd43ac57405cf5454d0241144bbc22f9c1e7702c71a5614577875a3e32c"
  },
  "design-feature-flags": {
    decision: "Two devices sign into the same account halfway through a rollout. How will they get the same variant?",
    consequence: "Hash the stable account ID with the rollout identity and seed. Keeping both stable preserves assignment while a threshold controls coverage.",
    scenario: "A customer signs in on another device. What keeps their assignment stable?",
    revision: "313e4e27daed2a5ffebe9e20fc1cbb90db6aa5d6ed6c25d8c5448574fc825e37"
  },
  "design-federated-ranking": {
    decision: "A strong result arrives from a slow catalog after page one has been delivered. What should a page-two cursor promise?",
    consequence: "Freeze participating sources and a bounded merged order for that search session. A refreshed search can include the late source without disrupting earlier pages.",
    scenario: "Talks misses the first deadline but has the strongest match. Can it enter the current session on page two?",
    revision: "f7bf35aff27730043997eadd9164acee87931a977ef6633ba6eba535f1c5de48"
  },
  "design-fenced-leases": {
    decision: "An old controller still has a command in flight when its successor acquires a lease. When can the successor act?",
    consequence: "The controlled resource must install the new generation and reject older commands. Lease ownership in the coordinator alone leaves an execution race.",
    scenario: "The new owner obtains generation 42 while an old command for generation 41 is in flight. When may the new owner begin?",
    revision: "55e7de4003a74f5985c77c9f039d0d014e361f3b8c69a046962d33648478f373"
  },
  "design-ferry-standby": {
    decision: "A car clears the ticket scanner but never boards. When does a standby car get that space?",
    consequence: "Track the scan separately from physical loading. Reassign the space after a departure official confirms its release and checks vehicle capacity.",
    scenario: "A scanned car breaks down before it reaches the vessel. When can its space go back to the queue?",
    revision: "7e6945c9af291fdd76c19c7ecc866938734ce543963b8b37d27ce44e32b6be7c"
  },
  "design-field-surveys": {
    decision: "A form changes from one choice to several. How would you compare this month\u2019s answers to last month\u2019s?",
    consequence: "Retain the form version per response. Aggregate only categories with an explicit compatible mapping, and report the change of measurement.",
    scenario: "A single-choice question becomes multi-choice. Can older answers still be aggregated?",
    revision: "bf70dca575725b03006b09ab6daa2b71642818ff2dd19a115a17a2d3413809d0"
  },
  "design-file-sync": {
    decision: "A laptop edits an offline copy while another device moves the file. Where will the edit appear?",
    consequence: "A stable file ID survives a path change. Comparing the base content revision can distinguish a move from a conflicting content edit.",
    scenario: "A rename and an edit reach the service in reverse order. How do you find the right file?",
    revision: "f92a140019e33ae334d44ca02a5968ac82dba63152d5388d261d275b8fdca110"
  },
  "design-following-feed": {
    decision: "A reader unfollows a publisher between page requests. How does that decision interact with the saved feed cursor?",
    consequence: "Pin membership for snapshot pagination, or recheck current membership on each page. State when the unfollow takes effect and use a stable post cursor under either policy.",
    scenario: "A reader unfollows an account between two page requests. What appears on the second page?",
    revision: "4f9f455dfe19e0625d843eb978d75a24b7e21f1a83c5f011fee2bcd252aea7e9"
  },
  "design-game-rejoin": {
    decision: "A laptop takes control of a player while their phone still has buffered moves. Which inputs count toward the score?",
    consequence: "Advance the player\u2019s control generation at the match authority. Reject old-generation commands and recover the new client from committed game state.",
    scenario: "A previously connected device sends an old move after the replacement takes control. Which input can the match accept?",
    revision: "8f46b541ecace5074449d8fb077d209e7752ec8e95b1c726663109416f7512ee"
  },
  "design-geospatial-alerts": {
    decision: "An alert region straddles longitude 180\xB0. How will the lookup handle a point just across the date line?",
    consequence: "Split or normalize wrapping bounds before the coarse index lookup. Apply the polygon test to resulting candidates in a consistent coordinate convention.",
    scenario: "A polygon crosses the international date line. How do you keep locations near the boundary?",
    revision: "ea0521ee03230b3c2a3b4c47da5e7a9ea0d6bb2f722bbe66feb5c1413e862a29"
  },
  "design-grocery-substitutions": {
    decision: "A shopper accepts a replacement at one price and the shelf price rises. Which price may checkout charge?",
    consequence: "Bind approval to the item, quantity and agreed price or ceiling. A price above that ceiling requires renewed consent or the fallback choice.",
    scenario: "A product price changes after approval but before checkout. What must be approved again?",
    revision: "bfd5b96be7287c2458fa8c26d03f2d181141775303caf1ab6dc81161cb9051f8"
  },
  "design-group-purchases": {
    decision: "A cancellation arrives as the deal closes at its minimum group size. Which buyers qualify?",
    consequence: "Order membership changes and closure at one authoritative decision point. Freeze the qualifying membership revision before charging buyers.",
    scenario: "A cancellation and the closing operation reach different servers at noon. Which count is final?",
    revision: "e7b5f1efaec200ac864b4a870645de574f62647e50a23c197a43cd343b719e56"
  },
  "design-home-exchanges": {
    decision: "One host accepts a week in July before the other host shortens the stay. Which agreement is binding?",
    consequence: "Bind each acceptance to the exact exchange revision. The changed dates require both parties to accept the new terms before confirmation.",
    scenario: "Ada accepts before Ben changes the dates. Which earlier acceptances still count?",
    revision: "ea4f28da8a55e48022a96800980d7f2043b97b62cad154433ed7023a54771a4a"
  },
  "design-incident-paging": {
    decision: "Escalation starts before an on-call handover and retries after it. Which responder should get the message?",
    consequence: "Resolve and record the applicable schedule revision under the escalation policy. A retry of the same notification targets its recorded recipient.",
    scenario: "A responder swaps shifts after the incident opens. Which schedule does escalation use?",
    revision: "6219cb745fb891f925df19ad37f6f9a30d44d0121bde03ffd736a3b0a18228dc"
  },
  "design-instrument-time": {
    decision: "A noninterruptible observation overruns as a priority experiment arrives. What start time can the scheduler promise?",
    consequence: "Keep the instrument occupied until an authoritative stop. Revise the queue using remaining setup time and make the priority start conditional on release.",
    scenario: "A high-priority request arrives while a noninterruptible experiment is running. What can the service promise?",
    revision: "43cb74bf549cb7c56b22146603317cff540720437467cb31591e981671872cf3"
  },
  "design-inventory-transfer": {
    decision: "Two warehouses request the final ten units from the same source. Where is stock reserved?",
    consequence: "A conditional debit at the source commits only available units. In-transit units stay separate until the destination confirms the transfer.",
    scenario: "Two teams reserve the last ten units for different transfers. Which reservations succeed?",
    revision: "0ee6e6cc3c6517de8c04fe6f5f405ec113c11b30007cd3395f1df7d9d3da66ae"
  },
  "design-ip-address-pools": {
    decision: "An allocator lists 256 free addresses scattered across small gaps. Which request can it fulfill?",
    consequence: "A single prefix needs a contiguous, aligned address range. Track free ranges and merge compatible neighbors before promising a block.",
    scenario: "The allocator has 256 free addresses in separate gaps. Can it grant a single 256-address block?",
    revision: "00c95d183e2426a3dc78bb8faf6eb00051d0a1f2c68e2533c7c819ad8256536d"
  },
  "design-irrigation": {
    decision: "A farm reports it used less water while an offline valve may still be open. When is that capacity available downstream?",
    consequence: "Distinguish unused daily volume from current flow capacity. Release shared canal capacity after confirmed closure or an enforceable end to the allocation.",
    scenario: "A farm uses less water than reserved. When can the district offer unused capacity to another farm?",
    revision: "dde4c1b690ab763f0cc901a712003bf91c414aec76e95039eeede86425252449"
  },
  "design-job-queue": {
    decision: "A paused worker finishes after another worker took its job. How will the destination decide whose write to accept?",
    consequence: "Attach the job\u2019s current lease generation to each write. The destination validates that generation before committing its side effect.",
    scenario: "A worker pauses beyond its lease, then resumes. Which writes can that worker still perform?",
    revision: "50c13177eaff455faad3e4bd2857563e20bd90d01332704a252cd699392153ec"
  },
  "design-key-rotation": {
    decision: "A consumer returns with a retired key after missing the overlap period. How should it regain access?",
    consequence: "Use an independent enrollment or recovery credential to fetch current trust material. Reenabling the retired key would extend its authority for every former holder.",
    scenario: "One service is offline throughout the overlap. How does it reconnect?",
    revision: "8321209b33cd4fa27b7e951e74378b892fda707e3dd0e0ae4a528258fc93763c"
  },
  "design-library-loans": {
    decision: "An offline reader reports a return while their old device can still open the book. When can the copy be lent again?",
    consequence: "Wait for a verifiable surrender of the usable license or its enforceable expiry. Reassigning earlier can create two active loans for one copy.",
    scenario: "An offline reader claims an early return from another device. When can the next reader borrow that copy?",
    revision: "8263e366d8607ed8b3c2ff0cb4d6b82e6231aa629f9f372eecfffa8b976f2317"
  },
  "design-link-aliases": {
    decision: "A scan reaches an edge cache 45 seconds after a publisher disables a link. How will you enforce a one-minute cutoff?",
    consequence: "Cache entries with at most one minute of remaining validity bound stale redirects. A disconnected cache must stop redirecting when that deadline passes.",
    scenario: "The team must disable a malicious link within one minute. What happens to cached redirects?",
    revision: "8c4d65ac9e9cfe7c6a98c73d1de9c4c04261be647086f4eb5d79c65879b28cb2"
  },
  "design-live-captions": {
    decision: "A viewer returns after missing a correction to a caption. What should replace their stale line?",
    consequence: "Send the latest segment snapshot and its revision. Apply newer sequenced changes from that point and discard older revisions.",
    scenario: "A viewer reconnects after missing a correction. What state restores the screen?",
    revision: "77c32be78de8532d2485903bc77a2fdfe91e70b8016c112fcfa24d7c75c2e380"
  },
  "design-localization-releases": {
    decision: "A translation places a plural count where the new app expects a timestamp. How can release catch the mismatch?",
    consequence: "Validate placeholder names and types against a versioned message schema. Serve the last compatible bundle to clients using an older schema.",
    scenario: "An app sends a count but a translation expects a date in that position. What prevents a broken screen?",
    revision: "4042525eaebb947d7dd8c8fa92584bde74dbef8f72e6bde20e01e9d15550644a"
  },
  "design-log-search": {
    decision: "A service emits a unique ID under a new field name for every request. Which data belongs in the search index?",
    consequence: "Cap indexed field cardinality per tenant and preserve bounded raw records separately. High-cardinality queries can use a slower explicitly scoped search.",
    scenario: "A team logs a unique value in every field. What prevents runaway index growth?",
    revision: "fcf59048a17303da737d49525c58475d8af45236ebc1d44b91bcc5f245c993a7"
  },
  "design-loyalty-redemption": {
    decision: "A shopper redeems points on a phone and at a till at the same moment. Which balance is authoritative?",
    consequence: "Commit each redemption against the current ledger balance with a unique operation ID. A losing request can show the updated balance without spending twice.",
    scenario: "Two terminals both try to spend the full balance. Which receipt can each show?",
    revision: "59e73a872e04f117aa67f5561c32d98e16eb92b7deb2212d79a7e913bfcfb446"
  },
  "design-marketplace-disputes": {
    decision: "A seller edits evidence while a reviewer writes a decision. Which document should the appeal panel receive?",
    consequence: "Attach the reviewed immutable file version to the decision. A later upload becomes separate evidence and leaves the original review reproducible.",
    scenario: "A reviewer opens a file that its uploader later replaces. Which version belongs to the decision?",
    revision: "f957ed6ca59f04e07a08e06be5ed174cf7fb240508bf604e2ccaeaa424e95bd8"
  },
  "design-matchmaking": {
    decision: "All players accept just after the last available match server is claimed. What happens to their queue positions?",
    consequence: "Reserve a server before confirming the match, or let a failed reservation dissolve the offer while preserving waiting priority for players who accepted.",
    scenario: "A region runs out of servers after all players accept. Which promises can the service still keep?",
    revision: "36f84d2fe940b569e9fbdb26ba4bbce037cab6ba815300877783c9a95ec79599"
  },
  "design-media-claims": {
    decision: "A rights holder grants permission retroactively after a partner received a restriction report. Which record changes?",
    consequence: "Reevaluate decisions for the covered territory and effective interval. Publish an identified correction while preserving the earlier report for reconciliation.",
    scenario: "A label grants access retroactively after reports have gone to partners. Which results change?",
    revision: "dcb8b64b04e0a933e98b50d96a12d30d966df7f6c9db36030f720c41725d9283"
  },
  "design-metrics": {
    decision: "A sensor sends yesterday\u2019s samples after a dashboard already displayed yesterday\u2019s mean. Which value should change?",
    consequence: "Place the readings in their event-time window. Recompute its sum and count and mark the resulting revision for clients that cached it.",
    scenario: "Which results change when delayed samples arrive after a dashboard query?",
    revision: "675fbd8cfac82b6348747e627855975249f3ddbe3051c32377140e074cb6e88e"
  },
  "design-model-promotion": {
    decision: "A replica loads the new model but fails to load its feature definitions. When can it accept traffic?",
    consequence: "Publish weights, features and transforms as one versioned release. Mark a replica ready only after it loads and validates the entire release.",
    scenario: "One replica loads the new weights but cannot load the feature definition. Can it serve?",
    revision: "322a0fae76e3d4379976bdde6dcd83ad059f341ddfc8bda99386b252dfd0a68b"
  },
  "design-moderation-appeals": {
    decision: "An appeal reverses one removal while another restriction remains active. What should readers see?",
    consequence: "Resolve the challenged action by ID and recompute visibility from all active restrictions. Reversing one decision need not restore public access.",
    scenario: "A reviewer approves reinstatement after a second independent removal. Which revision, if any, becomes visible?",
    revision: "ab1e30f3621894b4eb885141e855dfe1460f237783ae2a8197891fd1f8c5271e"
  },
  "design-multi-tenant-egress": {
    decision: "Many tenants open connections through one gateway to the same partner port. Which resource can run out first?",
    consequence: "Estimate concurrent translations per external address and destination tuple. Add address capacity or reuse connections before available source ports are exhausted.",
    scenario: "A single partner receives most connections. How do source port limits affect capacity?",
    revision: "98abaa7be7b2370129c77dcd68cef57cc9bba872f4ec2350d8100f1a564e2806"
  },
  "design-multicast-distribution": {
    decision: "Thousands of receivers miss the same packets. How can repair proceed while live data continues?",
    consequence: "Aggregate missing ranges and multicast shared repairs within a repair budget. Reserve capacity for current traffic so retransmissions cannot consume the entire link.",
    scenario: "An outage causes 4,000 clients to request the same missing range at once. How does recovery avoid overwhelming live delivery?",
    revision: "90c29c41a34606530d0636524d4499fedc9a0400dbe47a1dc139f55457a60ead"
  },
  "design-network-bandwidth": {
    decision: "A tenant sends tiny packets that exhaust CPU while using little bandwidth. Which limits would protect other tenants?",
    consequence: "Track per-tenant packet processing as well as bytes. Separate packet or CPU limits prevent equal byte shares from creating unequal processing load.",
    scenario: "A tenant sends millions of tiny packets. Should fairness count packets, bytes or CPU time?",
    revision: "9c1efa32131d2989f393837cf02c6ba1605294066b308b0fa429ffb84b15d3b0"
  },
  "design-network-policy-rollout": {
    decision: "An operator edits a switch between a successful dry run and deployment. What must the rollout check?",
    consequence: "Compare the live configuration version with the validated base before applying the change. Recompute and validate the proposed change when the base differs.",
    scenario: "A device changes after validation and before deployment. Which checks must run again?",
    revision: "1a6c17a2c13cf66eb029850187c94500e661bb1a4d6c60ccce0cddfc5192e664"
  },
  "design-notification-delivery": {
    decision: "A mail provider accepts a notification, but the delivery worker loses the response. What does a retry send?",
    consequence: "A stable delivery ID lets a provider with deduplication return the earlier acceptance. Without that feature, record the uncertain delivery and state the duplicate risk.",
    scenario: "A worker stops after the provider accepts a message but before the worker records success. What happens next?",
    revision: "d895a1efd5a845d9fce054da5913ba29617b5d7a14602ec94e4d0fa18a01c352"
  },
  "design-object-vault": {
    decision: "An upload sends all its chunks, then the client loses the completion response. What can a reader open?",
    consequence: "Publish one manifest after verifying all chunks. An upload ID lets the client recover the committed object version after a lost reply.",
    scenario: "A client finishes sending the bytes but times out before confirmation. What happens when it retries?",
    revision: "37ca3ce96fd19b25effeaf71927960ca4d4aa1ea1c0e79d83d04e43dc5402fe5"
  },
  "design-offline-maps": {
    decision: "A phone runs out of power halfway through a map update. Which roads can the navigation engine use on restart?",
    consequence: "Stage new tiles with their matching routing index. Switch the active manifest only after validating the complete region and retain its previous version through recovery.",
    scenario: "The battery dies after half the new tiles arrive. Which map opens?",
    revision: "2e23b73914b09d97d2bbb0e31b6443dcff5a5419b438a194b2ade6e0e03b305c"
  },
  "design-online-features": {
    decision: "A recovery job replays yesterday\u2019s purchases into a rolling total. How can the total remain stable?",
    consequence: "Deduplicate by durable event identity or restore state and offsets together. Apply the original event-time window when rebuilding each feature.",
    scenario: "A stream restore replays an hour of transactions. How do totals avoid growth?",
    revision: "998838aae5aa59371bfcadba7b510853ff015b60557b8918019d2a19d7118606"
  },
  "design-package-registry": {
    decision: "Two archives race to publish the same version. What bytes will later package installations receive?",
    consequence: "Verify each archive and claim the version in a conditional write. Every install resolves the winning digest until an explicit policy changes availability.",
    scenario: "Two publishers submit different files for the same version. Which one becomes visible?",
    revision: "9a5d663c5f0f68c30c6a1b294fca1d4a69ad5c367e172850d6c443e15392117b"
  },
  "design-packet-capture": {
    decision: "A workload migrates halfway through a capture window. How should an investigator interpret missing packets?",
    consequence: "Record host identity and coverage intervals around the handoff. Report uncovered intervals and distinguish overlapping observations before drawing conclusions.",
    scenario: "A workload moves to another host halfway through capture. What gap or duplicate can the operator see?",
    revision: "a218b5b173db8606063543f37752c80eb9829ec8accfa1dbd4e491e56daf52a9"
  },
  "design-podcast-editions": {
    decision: "A producer cuts an intro after a listener saves progress at minute ten. Where should playback resume?",
    consequence: "Store progress with the media edition. Map positions through known edit boundaries or ask the listener to choose when the editions cannot be aligned.",
    scenario: "A phone reports old-edition progress after a tablet plays the corrected episode. Which position wins?",
    revision: "7111f546ef7a94eabe264f40a43a4d5cef46bfa1b693f26e16628d1144f1becd"
  },
  "design-power-capping": {
    decision: "Available power suddenly falls below the total allocation. Which component must react before the next allocation update?",
    consequence: "Local controllers enforce safe limits immediately using a shedding priority. The slower central allocator can redistribute the reduced capacity afterward.",
    scenario: "A feed fails and available capacity falls by one third. Which load must shed first?",
    revision: "512bedad4dc74b4cc7efe9ba566a4340fc53adb56e3dee2b1ec5d6885589b02c"
  },
  "design-privacy-budgets": {
    decision: "An analyst loses the reply after the system releases a noisy statistic. How should a retry affect privacy cost?",
    consequence: "Persist the release identity, privacy charge and retrievable result together. A retry can return that exact release without drawing fresh noise or spending twice.",
    scenario: "A worker calculates a result and crashes before delivery. Can its reservation expire?",
    revision: "ab0d703101f79e65ef48ff00fa0090600dfdbbdae2b90c9d34ee9b84b148434e"
  },
  "design-proxy-auctions": {
    decision: "Two maximum bids have the same value. Which bidder wins when their requests reach different servers?",
    consequence: "Apply the published tie rule at the authoritative bid sequencer. Replaying accepted bid records then reproduces the winner without relying on client clocks.",
    scenario: "Two buyers each bid $50 just before close. What proves who won?",
    revision: "3247228522cbe61cc913181d64af01e33d04117170cb4e56b2d17a54d219d796"
  },
  "design-quota-allocation": {
    decision: "An upload exceeds its byte reservation midstream. Where can the service enforce the tenant\u2019s cap?",
    consequence: "Meter accepted bytes before durable storage. Reserve additional capacity atomically or stop at the original limit and release unused headroom.",
    scenario: "A client promises 50 MB and sends 60 MB. Where should the extra bytes stop?",
    revision: "d5317f20a0e499d1877749905560a17e4d5ec00ca6e48ba14152ee72cebc5c34"
  },
  "design-recall-notices": {
    decision: "A recall expands to include an earlier lot after some customers were already notified. Who receives another message?",
    consequence: "Compare affected purchases with the prior notice revision. Record recipients and delivery attempts per revision to reach newly affected customers and relay material changes.",
    scenario: "A notice expands to an earlier lot after initial email delivery. Who needs a new notice?",
    revision: "8f4c2a9188f26fec407bfd857c99b19a458eb3cfa0f41955bbe29060f170d80c"
  },
  "design-regional-failover": {
    decision: "The old primary returns with writes missing from the replacement. When can it accept traffic again?",
    consequence: "Keep the returning writer fenced until ownership and log positions agree. Reconcile divergent acknowledged records before serving reads that promise the new primary\u2019s state.",
    scenario: "The old region comes back while the replacement is active. What can it serve?",
    revision: "b8737a60f2e1ce726a6dc8b7b54ced0e3c4648a849e43eb4a7c94f6519b1d924"
  },
  "design-release-signing": {
    decision: "A binary changes after one of two reviewers approves it. Which earlier approval still applies?",
    consequence: "Sign approvals over a concrete artifact digest and policy revision. A changed digest starts a new approval set before the signing service can release it.",
    scenario: "A build is replaced after one approval. Which approvals apply?",
    revision: "4ed361bcbc667449fd91678224728681fc837df8cbcbcf5c3d6bbc611c4cead8"
  },
  "design-request-admission": {
    decision: "One zone loses the shared counter while requests keep arriving. Which requests can its gateways admit?",
    consequence: "A preallocated regional token budget lets isolated gateways admit only their unused share. Without a valid allocation, a strict global limit requires them to deny or defer requests.",
    scenario: "Servers in one availability zone lose access to the shared count. How many requests can they accept?",
    revision: "b1bf3722aebfc753f13ae4cc36003f2bada2ba02e29f33fabe8fbf07f080cee3"
  },
  "design-research-notebooks": {
    decision: "A scientist reruns a published notebook after a package disappears. Which stored artifacts make reproduction possible?",
    consequence: "Keep the exact dependency artifacts or a retained environment image alongside code, data and parameters. A package name alone cannot restore missing bytes.",
    scenario: "A dependency's registry removes the original package. Which runs still work?",
    revision: "f177f34965bc0cc762c6896183f52d51bcaad6afd9ee8c21f2dfb6b29d4b3ed7"
  },
  "design-restaurant-waitlist": {
    decision: "Two hosts offer the last four-seat table. How does a guest know the offer is still valid?",
    consequence: "Give one party a time-bounded claim on the table through a conditional update. Refresh the losing host\u2019s view before offering a different table.",
    scenario: "Two hosts offer the same table from different tablets. What does the losing host see?",
    revision: "50a21b96e8b01842c7d8ae57c53781ab5e9851c2966c532d0727260847b01041"
  },
  "design-resumable-ingest": {
    decision: "An upload repeats part seven with different bytes. Which version may finalization use?",
    consequence: "Bind the part number to its checksum in the upload session. Reject a conflicting retry or require an explicit versioned replacement before finalization.",
    scenario: "The same segment number arrives with different bytes. What response should it receive?",
    revision: "af375a0d3a38f667321f900612df1efd6b424d5e950cf809498cf80f6530d8a3"
  },
  "design-retail-returns": {
    decision: "A clerk and a mail portal both approve a return of the same unit. What makes one label valid?",
    consequence: "Claim the remaining eligible quantity atomically on the original order line. An authorization ID ties retries and the eventual refund to the same return.",
    scenario: "Store staff and the mail portal request a return for the last eligible shirt. Which authorization succeeds?",
    revision: "6a33a3de9cb92bb1367f4811cfebb7676775402fc8799e7dc9c48fe59b30de8a"
  },
  "design-ride-dispatch": {
    decision: "A driver accepts an offer after crossing a dispatch boundary. Which dispatcher may assign the ride?",
    consequence: "Resolve the offer by its original ID and conditionally claim the driver once. Location updates can change routing without creating another assignment.",
    scenario: "A driver crosses a city partition while an offer is pending. How does the service route the acceptance?",
    revision: "c62ea91218130bc1b92595d056db82f446e7d3c1e32314829b76ac100f6d4b74"
  },
  "design-rolling-node-upgrades": {
    decision: "A reboot times out and the host later announces that it is alive. When can the next host go offline?",
    consequence: "Wait for the correct software revision, healthy replicas and restored redundancy. A responding agent alone does not restore the availability budget.",
    scenario: "A host times out during reboot but later rejoins. When can its replicas count as healthy?",
    revision: "6a323f83ee3d48e53e4f450b13e7dbcb5dd21d88620ed7dd1246c27fde5b35f7"
  },
  "design-schema-registry": {
    decision: "Two teams based incompatible edits on the same schema version. How can publication avoid losing a change?",
    consequence: "Compare the expected base version at publish time. Validate the losing edit against the winning schema before accepting it as a later revision.",
    scenario: "Two teams submit different changes against version 7. Which versions can publish?",
    revision: "62983b135918e564d3d41e951ae5000874aa80abb10fdb3de1f592907c0a2633"
  },
  "design-search-index": {
    decision: "An index worker receives an old edit immediately after a document deletion. What prevents a stale search result?",
    consequence: "Store the deletion revision and reject older writes. Retain the deletion marker through the allowed replay window.",
    scenario: "An old update arrives after a deletion. How do you prevent the document from reappearing?",
    revision: "2c13c2bac6f6cc019127b16898ac0b98b874a8561c24e8d6530a62b8611c9906"
  },
  "design-season-leaderboard": {
    decision: "A correction moves a runner\u2019s scoring event later without changing their points. When could another runner pass them?",
    consequence: "Recompute the earliest event time at which the corrected history reached the total. A tied runner can gain rank even when neither score changes.",
    scenario: "A correction changes an old race but leaves the runner's final total unchanged. Could their rank still change?",
    revision: "f41261c6f428d86162d2f20c8063f747fd77bca59fa18e960d88b1b947956516"
  },
  "design-sensor-calibration": {
    decision: "Two certificates cover the same instrument and sample time. Which corrected value should a dashboard use?",
    consequence: "Apply a documented priority or treat the overlap as unresolved. Keep the raw reading and calibration revision so corrections can be reproduced.",
    scenario: "Two calibrations overlap for the same serial number. Which one is valid?",
    revision: "98b081c0e983f9f1364c0918df9e37915a7ab242731c5956d463b1e5a612dbbe"
  },
  "design-service-discovery": {
    decision: "A watcher resumes from a revision the directory has already discarded. How can it avoid missing a service removal?",
    consequence: "Replace local state with a complete snapshot at a known revision. Subscribe to changes after that revision before publishing the rebuilt directory.",
    scenario: "A reconnecting watcher missed events after the directory compacted its log. What should it fetch?",
    revision: "38ed233813db34e0fd20a5d1c10cee52f99cfbabfe0201f43c9a79ce1414e7cf"
  },
  "design-shuffle-service": {
    decision: "A completed mapper loses its output after some reducers have read it. How much of the job must repeat?",
    consequence: "Track partition dependencies and map attempt IDs. Regenerate the missing partition and invalidate dependent work when its consumed generation cannot be reused.",
    scenario: "A map output disappears after some reducers consumed it. Which tasks must run again?",
    revision: "720dea7dd40b1f7c5cc9b7bf5f7bcfdbe5f7f3aa39a71f52e6c605567faf8b42"
  },
  "design-split-payments": {
    decision: "Three sellers share a payout with a leftover cent. Who gets that cent if settlement retries tomorrow?",
    consequence: "Allocate integer minor units with a stable remainder rule and seller ordering. Save the allocation so a replay reproduces every ledger entry.",
    scenario: "Three sellers split an amount that cannot divide evenly. What rule makes the result repeatable?",
    revision: "cc524a72c579ee3bc493e1121abac35600d827959181131adca23b8459f92330"
  },
  "design-sports-stat-corrections": {
    decision: "A scoring correction arrives before the original play on a fan\u2019s phone. How can the display recover?",
    consequence: "Apply monotonic revisions per play and fetch a snapshot on a missing dependency. Receiving the older play later must not undo its correction.",
    scenario: "A client receives the correction before the original goal. What should it display?",
    revision: "f3f727886ed2be3c5ba9d9f44b788696cc7733db5cc80ba297dbb267c103b318"
  },
  "design-spot-checkpoints": {
    decision: "An instance stops halfway through writing its next checkpoint. Where does a replacement resume?",
    consequence: "Publish a completion manifest only after all checkpoint parts are durable and verified. Restart from the most recent complete compatible checkpoint.",
    scenario: "The warning comes just after a checkpoint starts. Which checkpoint can a replacement trust?",
    revision: "032e5abc5ba6520f5fc8b03ba88846e3c47bc4461eaf481fe4fbc41c194219a9"
  },
  "design-sql-proxy": {
    decision: "The payroll app loses its connection during COMMIT. How can it determine whether a salary update reached the database?",
    consequence: "A durable request ID written in the transaction lets the client look up its outcome. A disconnected session alone cannot establish that the transaction rolled back.",
    scenario: "The primary fails during COMMIT. What can the client learn about the transaction?",
    revision: "ca60eee1b2633ecf57c0da4bbfb76fe87a3de9c0e6d2acfce7e1995a3366a1d3"
  },
  "design-storage-tiering": {
    decision: "An archived object finishes restoring after its name was overwritten. Which bytes did the reader request?",
    consequence: "Bind the restore ticket to an immutable object version. Publish restored bytes for that version and leave the newer name binding intact.",
    scenario: "A newer object replaces the archived one before retrieval finishes. Which bytes may a request return?",
    revision: "c31f4da3224f67393af0d34029d6299427a8d87636b453f163f27952c6f79866"
  },
  "design-stream-joins": {
    decision: "A shipment reaches the pipeline after midnight for an order placed yesterday. Which report receives the correction?",
    consequence: "Choose the reporting date from the business event agreed in the contract. Retain join state long enough to revise that date after late arrivals.",
    scenario: "A shipment arrives 15 hours after its order. Which daily count changes?",
    revision: "54a160ef56533c0c657722fc8138219badb41e18c7b651625964f17482fd5afc"
  },
  "design-tcp-load-balancer": {
    decision: "A routing process restarts during a long download. How does the next packet reach the same backend?",
    consequence: "Replicated flow state or a stable selection rule can preserve backend affinity. A connection with lost translation or endpoint state may require reconnecting.",
    scenario: "A load balancer restarts and loses its flow table. Which connections can recover?",
    revision: "aca970f856e79841347e76698d44070ba27c40c1cfa7f99a5cae57b1fbb16f99"
  },
  "design-telescope-time": {
    decision: "An urgent observation overlaps another target\u2019s last visibility window. What can a revised schedule recover?",
    consequence: "Model visibility and slew time explicitly. Record the displaced time and distinguish a recoverable booking from a target lost for the night.",
    scenario: "An urgent observation displaces a scheduled target whose window is closing. Who loses time?",
    revision: "4cabcd7c4ddd777d75faf21d5b8c5277b6f9918fb5b13677a134c22da329d4bd"
  },
  "design-test-scheduling": {
    decision: "A release fills every executor with long tests just before a small change arrives. How will the small check get a turn?",
    consequence: "Reserve some capacity for short or interactive work, or use a scheduler with bounded preemption. Queue priority alone cannot interrupt an occupied machine.",
    scenario: "One release fills the queue with two-hour jobs. How does a new check start?",
    revision: "ee7f22a614c12e5298e7545c120d05c628221dec39aa54758c5c1376530646b4"
  },
  "design-ticket-reservations": {
    decision: "An expired seat hold and a successful payment name the same seat. Which record determines whether to issue a ticket?",
    consequence: "Issue the ticket only if the payment still owns the active hold at commit. Reconcile a late charge against its original payment ID.",
    scenario: "A slow payment completes after another buyer holds the seat. What happens to the money and both orders?",
    revision: "11b75d6632dd1159e5e014a8d7bff82e1816e0592e68e89327ddc9cd316181c7"
  },
  "design-time-sync": {
    decision: "Outbound packets take five milliseconds and replies take fifty. How much confidence should a client place in the clock estimate?",
    consequence: "A midpoint estimate assumes symmetric delay. Record uncertainty, reject unsuitable samples, and avoid promising tighter time order than observations support.",
    scenario: "The forward and return paths have different delays. How does that affect the estimate?",
    revision: "498a51ede72f53ec2eb2b6a20aef049a076a970276fe6cbb9cfe0b6fe5f2f997"
  },
  "design-time-travel-ledger": {
    decision: "Two entries share an effective time but one arrived after a report closed. Which balance should each query return?",
    consequence: "Record both effective time and recording time. A stable sequence breaks ties while the query\u2019s knowledge cutoff determines which entries were visible.",
    scenario: "Two transfers arrive with the same effective timestamp. How are results ordered?",
    revision: "4ae81fd1990a9e8d97a74e34140d0ff2a5f0f3d1d16feed7d89f535daa6e9dc1"
  },
  "design-tournament-brackets": {
    decision: "An official retries a winning result after the next match already exists. How will the bracket stay consistent?",
    consequence: "Identify promotion by its source match and result revision. An identical replay reuses the destination slot. Corrections require an explicit bracket revision.",
    scenario: "A referee submits the same result twice. How do you avoid creating another next-round match?",
    revision: "ac4ff7e8465d67849d1b8e96e4fee99e6db4edfa76cfcfada59dc772a5b6e937"
  },
  "design-traffic-replay": {
    decision: "A replay creates a different order ID from production. What should the replayed checkout request reference?",
    consequence: "Capture the staging response and map its order ID to the original trace identity. Rewrite dependent requests inside the isolated replay environment.",
    scenario: "A response creates a new order ID used by the next request. How does replay find the staging ID?",
    revision: "54bde52a41ba74d94a8c35895fe8abcda0295831ef076cf21d012cd0106de83a"
  },
  "design-transit-arrivals": {
    decision: "A bus sends a ten-minute-old fix after its current location reached the next stop. How should the rider display change?",
    consequence: "Keep the latest accepted position for the current trip using observation time and sequence. A historical correction need not move the live marker backward.",
    scenario: "A delayed position arrives after the bus passed a stop. How do you avoid moving it backwards?",
    revision: "62bc75df6591c636d5a6203c5429ce1de88d8e67e73964c2ad0413ba6e89099e"
  },
  "design-transit-peering": {
    decision: "A customer advertises a default route it never owned. Which policy stops that route reaching a peer?",
    consequence: "Match proposed exports against the prefixes and network identities that both owners approved. Reject the default route unless the approved agreement explicitly permits it.",
    scenario: "One customer adds a default route to its export list. How do you prevent accidental transit?",
    revision: "2fa763905c6414e78e5f95337c87e2f48f404b8bffaf842eeaa69fd2e1fce25f"
  },
  "design-two-sided-discovery": {
    decision: "A buyer picks an illustrator from a cached result just after they pause invitations. Which step must check availability?",
    consequence: "Recheck pause state and invitation capacity when admitting the invitation. A cached ranking may remain visible while its delivery action becomes unavailable.",
    scenario: "A seller pauses after appearing on a cached results page. What happens when a buyer invites them?",
    revision: "4584aa6f5367d5a3d3be4b5c301dcb0f9f7c83905aeec6b4ccfa8dfed683343a"
  },
  "design-vehicle-map-matching": {
    decision: "A van disappears inside a tunnel and returns on a parallel road. What route can the map actually claim?",
    consequence: "Represent alternative paths or an uncertain gap using observed fixes and travel constraints. Preserve confidence separately from the displayed best estimate.",
    scenario: "A van enters a tunnel and exits on a different road. How is the gap represented?",
    revision: "b9d17fbf4aa9e23c08bed36dd2f9251e4b82546071d58e820ba8003cc6cf66cf"
  },
  "design-video-transcoding": {
    decision: "A segment finishes rendering before its worker crashes. How will the replacement decide whether to render it again?",
    consequence: "Identify the segment by source revision, encoding settings and range. Publish a verified completed artifact under that identity before marking the task done.",
    scenario: "A worker finishes a segment and loses its reply. What can another worker safely reuse?",
    revision: "ad3672d138cd69d8ec5477f03ccf879c01728df0f2fd3e19ab44d03529a14c39"
  },
  "design-volume-attach": {
    decision: "The controller crashes after revoking the old writer but before saving the new attachment. What should its successor check?",
    consequence: "Read the storage authority\u2019s current fence generation. Resume the recorded operation at that generation before allowing a new host to write.",
    scenario: "The storage service fences the old host, but the controller crashes before updating the attachment record. What should retry do?",
    revision: "04adccaa89fb23bad3bd0188468987bb833b137cecdd195009a95372e271458e"
  },
  "design-volume-snapshots": {
    decision: "A host loses power after a snapshot acknowledgment. What metadata must survive on restart?",
    consequence: "Commit the snapshot root and all referenced data before acknowledgment. Defer reclaiming old blocks until no retained root can reach them.",
    scenario: "A power loss follows acknowledgment of a snapshot but precedes cleanup of old metadata. What must restart recover?",
    revision: "8ae9d07bbdd954fb0d2c26311a4ce0c5a10a7772cbff37a0dc7fa86907a241e6"
  },
  "design-watch-parties": {
    decision: "One host presses play while another seeks ahead. How will every viewer choose a playback position?",
    consequence: "Serialize commands against the room timeline revision. Share an accepted position and server-time anchor so delayed clients can derive current playback.",
    scenario: "Two authorized hosts issue play and seek within one round trip. Which timeline do clients follow?",
    revision: "8a03953977541df786bc55325a5a44683d4a313e0d65d42109aae2d337f56f34"
  },
  "design-webhook-delivery": {
    decision: "A shop endpoint takes a minute to acknowledge every shipment. How will the next shop receive its event promptly?",
    consequence: "A per-shop delivery queue with a concurrency limit prevents slow retries from consuming every available worker.",
    scenario: "One receiver times out for every event. How do other shops keep receiving shipments?",
    revision: "187c5fac1ed0a9421ce3e56594d4d9ac829e6977284056aa495f4b61df7724cb"
  },
  "design-word-games": {
    decision: "The official word list changes after some players submit. Which leaderboard comparisons remain fair?",
    consequence: "Pin each attempt to the puzzle and scoring revision. Recompute compatible attempts from retained evidence or publish separate standings when scores cannot be compared.",
    scenario: "A correction changes the valid answer after some players already finished. Which results can still be compared?",
    revision: "11b91912daa0d578b1a281042a4d7074566bad92dddb25392a20aca19c7446e7"
  }
};

// ../shared/design/stage-examples.json
var stage_examples_default = {
  "design-link-aliases": {
    data: "The alias record binds a destination and enabled state to an owner. An atomic uniqueness check can prevent two publishers claiming /summer.",
    interfaces: "A redirect includes the destination. A disable response should say when cached visitors will stop reaching it."
  },
  "design-request-admission": {
    data: "One authority can spend the last unit for a customer. Regional budgets also work if their combined allowances stay within the limit.",
    interfaces: "When two servers request the last unit, at most one can return an admission under a strict quota."
  },
  "design-notification-delivery": {
    data: "Keep one delivery record per notification, recipient and channel. Store provider acceptance separately from confirmed delivery.",
    interfaces: "Return a request ID when work is accepted. A provider timeout leaves the delivery outcome uncertain."
  },
  "design-following-feed": {
    data: "A post needs a stable ordering key for equal timestamps. The follow relationship and current visibility determine who can read it.",
    interfaces: "A cursor names a position in the chosen order. Explain how an unfollow or deletion affects the next page."
  },
  "design-object-vault": {
    data: "An upload manifest can name verified parts. A completed object version points only to a complete set of bytes.",
    interfaces: "A client that loses a completion receipt can ask for the result of that upload ID before sending more bytes."
  },
  "design-proxy-auctions": {
    data: "Keep the highest accepted maximum for each buyer and the acceptance order that breaks ties.",
    interfaces: "Repeating a bid ID with the same terms returns the first receipt, even if bidding has since closed."
  },
  "design-retail-returns": {
    data: "Track authorized quantity per order line, physical receipt, inspection and refund. One authorization can remain open while a different shirt from that line gets refunded.",
    interfaces: "After a response is lost, the client can look up the authorization for the same return request."
  },
  "design-restaurant-waitlist": {
    data: "Track party size and which active offer holds a usable table until expiry.",
    interfaces: "Two parties accepting the same table need a single decision. An expired offer cannot confirm the table."
  },
  "design-podcast-editions": {
    data: "A playback position belongs to a specific edition. New audio can invalidate a time offset saved against an older edition.",
    interfaces: "An explicit restart can move progress backward. A delayed save from an old playback session should not undo it."
  },
  "design-localization-releases": {
    data: "Store expected placeholders with the message revision. Approval of old text does not authorize changed placeholders.",
    interfaces: "A locale lookup should select a compatible approved release for the requesting app version."
  },
  "design-marketplace-disputes": {
    data: "Pin evidence revisions to the case so later changes cannot silently change the basis of a decision.",
    interfaces: "A timely response gets a durable receipt. A retry can recover that receipt after the deadline."
  },
  "design-baggage-custody": {
    data: "A scan records bag, journey, place and event time. Keep corrections linked to the original scan.",
    interfaces: "Replaying a scan can confirm its previous receipt without inventing another physical handoff."
  },
  "design-recall-notices": {
    data: "A receipt can contain two kettles of one model from different lots. Keep the available lot evidence for each item.",
    interfaces: "A receipt lookup can report one confirmed match and one item that needs a lot check. Identify the notice revision used for each answer."
  },
  "design-library-loans": {
    data: "Track the ten licenses for this title. State when each loan or outstanding hold releases a license to the next eligible reader.",
    interfaces: "An offer that expired before acceptance must not consume a license already allocated to the next reader."
  },
  "design-loyalty-redemption": {
    data: "Track which unexpired credits each redemption consumes so a reversal can account for the same units.",
    interfaces: "Repeating the checkout ID and amount should recover the original decision. A different amount needs conflict handling."
  },
  "design-group-purchases": {
    data: "Record the quantity fixed for each buyer when the group closes, separately from that buyer\u2019s payment state.",
    interfaces: "Confirm which quantity change or cancellation was accepted before noon. A retry after closing returns the earlier decision if it was already recorded."
  },
  "design-event-admission": {
    data: "An offline scanner needs a durable record of tickets it consumed. Disjoint admission rights can bound duplicate entries.",
    interfaces: "A repeated scan at one gate must report the earlier use even after the scanner restarts."
  },
  "design-moderation-appeals": {
    data: "Keep the content revision and evidence that the reviewer saw, with separate rights for authors and reporters.",
    interfaces: "The author can retrieve their appeal decision without seeing another person\u2019s private report."
  },
  "design-digital-gifts": {
    data: "The purchased gift has one redemption state even if the delivery address and message change.",
    interfaces: "A resend can issue a new delivery link while preserving one redeemable gift."
  },
  "design-course-prerequisites": {
    data: "An enrollment decision can store the rule revision, transcript facts and any approved exception.",
    interfaces: "If a bundle requires two courses together, the response must describe one outcome for the entire bundle."
  },
  "design-tournament-brackets": {
    data: "Each downstream slot identifies its source match and the accepted result revision.",
    interfaces: "A score correction names the prior result. A stale correction must not overwrite a newer ruling silently."
  },
  "design-home-exchanges": {
    data: "Track participants and overlapping stay intervals for each accepted exchange.",
    interfaces: "Confirm the exchange only after all households accept the same dates and terms. A temporary hold can expire while a household considers the proposal."
  },
  "design-media-claims": {
    data: "Store a claim\u2019s effective dates separately from when it was submitted or corrected.",
    interfaces: "A rights lookup must identify territory and effective date. A retrospective correction can change a later lookup."
  },
  "design-sports-stat-corrections": {
    data: "Store the goal\u2019s revision and contribution so the old contribution can be removed from each affected total.",
    interfaces: "Replaying the same correction should produce one revised score."
  },
  "design-community-grants": {
    data: "A restricted eligibility record can authorize a ballot without exposing the voter in the public tally.",
    interfaces: "Define which ballot revision counts at close. A retried receipt must not grant a second vote."
  },
  "design-container-registry": {
    data: "Manifests and pending uploads can keep a content layer live. Cleanup must account for concurrent publication.",
    interfaces: "A client can resume a named upload and verify the final digest before attaching a tag."
  },
  "design-test-scheduling": {
    data: "A test result belongs to a specific job attempt. A late worker must not replace a decision from a newer attempt.",
    interfaces: "Cancellation can stop new claims immediately. State how an already-running test learns it should stop."
  },
  "design-code-search": {
    data: "An indexed hit should identify repository, commit, path and location. Access is evaluated for the current caller.",
    interfaces: "A hit that disappeared from the branch can still name the indexed commit, subject to current permissions."
  },
  "design-change-data-capture": {
    data: "A deletion needs a key and log position even when the row no longer exists.",
    interfaces: "A resume token should identify a committed position. State what happens when that position has expired."
  },
  "design-data-backfills": {
    data: "An explicit publication record can pick one fully validated output version while another version is being built.",
    interfaces: "A backfill request names the date range and input revision. A worker retry identifies the original run and partition to recover the correct output."
  },
  "design-data-erasure": {
    data: "Tie a deletion request to the account generation. A later account using the same identifier is a different subject.",
    interfaces: "A retry continues the original scope and reports outstanding work. It must not erase the new account."
  },
  "design-schema-registry": {
    data: "An immutable schema ID should continue to resolve to the exact definition used to encode old records.",
    interfaces: "Registration returns the accepted definition ID and reports an incompatibility without replacing the old definition."
  },
  "design-audit-trail": {
    data: "A transaction ID and stable event ID bind the audit record to the business change.",
    interfaces: "Define whether success means both the change and its audit evidence are durably committed."
  },
  "design-data-lineage": {
    data: "An edge can identify an actual input version used to produce a particular output version.",
    interfaces: "An emitter retry should update or return the same run without adding another dependency for identical evidence."
  },
  "design-distributed-cron": {
    data: "A schedule revision and intended firing time identify an occurrence across scheduler restarts.",
    interfaces: "Pausing a schedule can block future dispatch. State whether a worker already holding an occurrence may finish."
  },
  "design-analytics-ingest": {
    data: "Retain accepted event IDs for the promised retry window and state the behavior after expiry.",
    interfaces: "A partial acknowledgment identifies the rows accepted so the sender can retry the rest."
  },
  "design-dataset-versions": {
    data: "A published manifest identifies the exact shard versions in a training dataset. If required data must be removed, record which revisions became unavailable.",
    interfaces: "A reader opening a published revision must see a consistent manifest even while a later revision uploads."
  },
  "design-offline-maps": {
    data: "Use a manifest generation to select one compatible set of tiles. Partially downloaded files stay outside the active set.",
    interfaces: "Resume a missing tile by its expected digest. Switch the visible map when every required tile is verified."
  },
  "design-geospatial-alerts": {
    data: "Preserve the location observation time and the alert boundary version used to classify a recipient.",
    interfaces: "A cancellation names the warning and its revision. A delayed older update cannot reactivate that warning after the cancellation takes effect."
  },
  "design-online-features": {
    data: "Pair each entity key with a feature definition and observation time. A value can be present but too old to use.",
    interfaces: "Distinguish a missing feature from a measured zero, and identify the version used to serve the request."
  },
  "design-key-rotation": {
    data: "Record which database credential versions each service can use. Track cached authentication and open connections separately from newly authenticated sessions.",
    interfaces: "A repeated rotation request should report the same target version and progress."
  },
  "design-dns-resolver": {
    data: "Key cached responses by name, type and class, with expiry for both positive and negative results.",
    interfaces: "A timeout is not evidence that a name does not exist. Define what the client receives if no usable cache entry remains."
  },
  "design-certificate-issuance": {
    data: "An order binds a domain, public key and time-limited validation evidence.",
    interfaces: "Polling a retried order can return its existing certificate or pending status without issuing another certificate."
  },
  "design-release-signing": {
    data: "Bind each approval to the exact digest, release channel and approver identity.",
    interfaces: "Changing the artifact digest invalidates its old approvals even if the file name stays the same."
  },
  "design-privacy-budgets": {
    data: "Record each reservation against a specific budget and operation. Concurrent work cannot spend the same remaining amount.",
    interfaces: "A successful reservation consumes available budget once. State when a canceled operation can release it."
  },
  "design-database-resharding": {
    data: "A range has one writable owner at a given generation. Migration progress is separate from write authority.",
    interfaces: "An old router gets a newer ownership generation or a retry response instead of a second valid writer."
  },
  "design-resumable-ingest": {
    data: "A final manifest fixes segment order, lengths and checksums.",
    interfaces: "The client can request the verified segment set and upload only what is missing."
  },
  "design-log-search": {
    data: "An index hit needs a stable segment ID and offset so it resolves to the original event.",
    interfaces: "A cursor should state whether late events enter an existing search or require a fresh search."
  },
  "design-regional-failover": {
    data: "Track which acknowledged orders have reached durable storage in the second region. Bound the unreplicated interval before accepting writes that would break the loss promise.",
    interfaces: "An ambiguous order retry needs its original operation ID and a policy for receipts missing in the new region."
  },
  "design-incident-paging": {
    data: "Record the incident generation, escalation deadline and acknowledgments against that generation.",
    interfaces: "A delayed acknowledgment for yesterday\u2019s incident must not stop the current page."
  },
  "design-distributed-id": {
    data: "Persist the state that prevents ID reuse when an issuer restarts or its clock moves backward.",
    interfaces: "Reusing an ID with different content is a conflict. It must not silently replace the original event."
  },
  "design-quota-allocation": {
    data: "Track outstanding grants separately from completed consumption for each workspace.",
    interfaces: "Completing the same grant twice should return the first result without charging its units again."
  },
  "design-time-travel-ledger": {
    data: "Keep effective time and recording time. A correcting entry links to the original instead of destroying its history.",
    interfaces: "An identical transfer retry can recover its receipt while a changed amount needs another decision."
  },
  "design-distributed-tracing": {
    data: "Trace and span IDs identify duplicates. Parent IDs can refer to spans that have not arrived.",
    interfaces: "Missing telemetry can mean sampling, delay or loss. It does not prove that the application skipped an operation."
  },
  "design-device-configuration": {
    data: "A manifest ties a configuration revision to compatible devices. Track desired and observed versions separately.",
    interfaces: "An acknowledgment should say whether the device merely downloaded the change or successfully applied it."
  },
  "design-blob-dedup": {
    data: "Within one tenant, matching files can reference shared bytes. Track each name, permission and deletion independently.",
    interfaces: "Knowing a file checksum alone should not grant access to another tenant\u2019s bytes."
  },
  "design-traffic-replay": {
    data: "Record which request depends on an earlier result so replay can preserve required ordering.",
    interfaces: "When a run stops, outstanding requests need a stated disposition before a new run can claim completion."
  },
  "design-sql-proxy": {
    data: "Pin a transaction to one backend connection. A temporary table can require that connection to remain assigned to its client after commit.",
    interfaces: "If the primary disappears during COMMIT, report an uncertain outcome. A client can use a durable operation ID to establish whether its write committed."
  },
  "design-ip-address-pools": {
    data: "Store each aligned prefix with its routing domain and current owner. Check for overlap inside that domain before committing the allocation.",
    interfaces: "A timed-out allocation retry should recover the recorded prefix or failure for the same request."
  },
  "design-fenced-leases": {
    data: "Record a generation for each instrument. Before its new owner starts, the controller must install that generation and stop accepting commands from earlier owners.",
    interfaces: "After a lost renewal response the caller must establish its current authority before acting."
  },
  "design-network-policy-rollout": {
    data: "A validation result names the policy and routing snapshot on which the check ran.",
    interfaces: "An unsupported rule produces an unknown or unsupported result, even when other checks passed."
  },
  "design-cdn-purge": {
    data: "A generation attached to a cache fill can show that the fill started before an invalidation.",
    interfaces: "For a disconnected site, state when it must stop serving an old generation to uphold the purge deadline."
  },
  "design-service-discovery": {
    data: "An endpoint registration has a lease generation. A stale removal must not erase a later registration.",
    interfaces: "A client removing an endpoint names the generation it observed and can detect a newer one."
  },
  "design-edge-routing": {
    data: "Assign nonoverlapping regional capacity budgets to routers if simultaneous routing decisions must respect a hard limit.",
    interfaces: "When capacity measurements age, select among the customer\u2019s permitted regions. If none can admit the request, report the overload under the agreed policy."
  },
  "design-tcp-load-balancer": {
    data: "A flow mapping ties both traffic directions to one backend for the lifetime of the connection.",
    interfaces: "A reply must traverse a path that preserves the connection identity visible to the client."
  },
  "design-erasure-repair": {
    data: "Track fragment identity, generation, checksum and failure domain before placing a replacement.",
    interfaces: "A reconstruction can use only verified source fragments for the same object generation."
  },
  "design-volume-snapshots": {
    data: "A published block pointer must reference durable bytes. Snapshots retain their block mappings when a clone writes.",
    interfaces: "A clone read first resolves its own changed block or the appropriate immutable ancestor."
  },
  "design-cluster-autoscaling": {
    data: "Track workloads that can safely stop separately from those that need replacement capacity. Check placement and disruption limits before draining a machine.",
    interfaces: "A launch request needs a stable provider operation ID so a timeout does not create duplicate capacity."
  },
  "design-spot-checkpoints": {
    data: "An attempt can publish a result only while it owns the accepted task revision.",
    interfaces: "Restoring a checkpoint requires matching compatible input and program versions."
  },
  "design-transit-peering": {
    data: "Record both network owners\u2019 approvals against network identities and a connection revision. Recreating a network under its former name cannot restore an old approval.",
    interfaces: "Overlapping private address ranges need an isolation or translation policy before exposing a route."
  },
  "design-volume-attach": {
    data: "Persist the attachment generation and enforce it at the storage target, including after a controller restart.",
    interfaces: "Forced detach should state the treatment of in-flight or unflushed writes before a new writer starts."
  },
  "design-storage-tiering": {
    data: "Track the content generation and prior migration operation when copying an object between tiers.",
    interfaces: "A delayed callback must match the same generation before it can publish the new location."
  },
  "design-network-bandwidth": {
    data: "A scheduler can lend unused bandwidth while retaining ownership of guaranteed shares.",
    interfaces: "If guarantees exceed capacity, admission must reject or explicitly renegotiate them."
  },
  "design-multi-tenant-egress": {
    data: "Bind translated connection state to tenant identity and a lifetime sufficient to reject stale packets.",
    interfaces: "Reusing a port too early can misdeliver delayed traffic. State how the old mapping expires."
  },
  "design-time-sync": {
    data: "Represent uncertainty as well as a time estimate. A bad source should not silently narrow the uncertainty bound.",
    interfaces: "Between observations, report a growing bound that accounts for worst-case clock drift."
  },
  "design-rolling-node-upgrades": {
    data: "A drain admission tracks every partition whose redundancy will decrease on that host.",
    interfaces: "Recheck concurrent drains before approval. Individually safe requests may be unsafe together."
  },
  "design-shuffle-service": {
    data: "Track which map attempt produced each committed partition and which outputs need recomputation after loss.",
    interfaces: "A reducer selects one accepted attempt so duplicate speculative outputs do not double a contribution."
  },
  "design-packet-capture": {
    data: "Capture admission must bind an authorized tenant to its current traffic and a bounded retention policy.",
    interfaces: "A gap in a capture can mean a dropped sample at the collector. It does not prove the packet never traversed the network."
  },
  "design-power-capping": {
    data: "Track enforceable device allocations apart from recent meter observations.",
    interfaces: "If telemetry stops, a rack applies a local cap that remains safe for the available feed capacity. Define how it learns or bounds a sudden loss of capacity."
  },
  "design-multicast-distribution": {
    data: "A snapshot marks a publisher generation and position. Only compatible later updates advance that state.",
    interfaces: "A changed publisher generation tells a client when its old sequence cannot safely resume."
  },
  "design-matchmaking": {
    data: "A roster offer binds the party members and slots it reserved. A later party edit must not silently change that roster.",
    interfaces: "Accept and withdraw identify the same offer revision. The result should identify which transition won."
  },
  "design-cold-chain": {
    data: "Use effective times for sensor assignment so a delayed measurement is associated with the right shipment.",
    interfaces: "A receipt identifies the measurement and sensor. Replaying it should not extend a temperature excursion."
  },
  "design-watch-parties": {
    data: "An authoritative timeline can store media version, playback position, server-time anchor and generation.",
    interfaces: "A seek command needs an accepted order so a delayed play command cannot undo a newer seek."
  },
  "design-airport-gates": {
    data: "Distinguish planned gate reservations from observed physical occupancy.",
    interfaces: "An update based on a stale assignment must report the conflict before the crew moves the aircraft."
  },
  "design-electric-demand": {
    data: "Tie each accepted reduction to its device, program and interval. Pin the baseline for that interval so the operator can distinguish committed power from estimated savings.",
    interfaces: "An offline device should know when its curtailment instruction expires without waiting for another network message."
  },
  "design-instrument-time": {
    data: "Keep instrument occupancy separate from booked time. A noninterruptible run can exceed its reservation.",
    interfaces: "A repeated start event must not consume a second booking or double the quota charge."
  },
  "design-word-games": {
    data: "Separate puzzle revision and unranked practice from official attempt timing and scores.",
    interfaces: "The same submission ID must return the official result already recorded for that attempt."
  },
  "design-irrigation": {
    data: "Reserve flow capacity across every shared canal segment as well as the farm\u2019s volume allowance.",
    interfaces: "An allocation specifies rate, duration and cutoff. A disconnected gate needs enough information to close locally."
  },
  "design-bike-rentals": {
    data: "Physical lock state, rental ownership and billing can disagree temporarily. Record evidence for each.",
    interfaces: "Retry the same unlock request by its operation ID and reconcile the bike\u2019s actual lock response."
  },
  "design-elevator-dispatch": {
    data: "The local car controller owns safe motion. A dispatch assignment can change without proving a passenger was served.",
    interfaces: "A hall request is served only when the defined arrival and door conditions hold."
  },
  "design-grocery-substitutions": {
    data: "Keep the ordered item, proposed substitute and charged item distinct.",
    interfaces: "Approval applies to a specific substitute, quantity and price. A different proposal needs fresh consent."
  },
  "design-charger-network": {
    data: "Link meter evidence to a specific charging session and tariff revision. Authorization alone does not prove consumption.",
    interfaces: "A receipt can identify meter interval and price version so a driver can reconcile the charge."
  },
  "design-classroom-seating": {
    data: "Distinguish a desk\u2019s capabilities from private student needs. Share only the information required to seat the student.",
    interfaces: "Publish a seat assignment revision so a student and the hall register can identify stale instructions."
  },
  "design-appointments": {
    data: "A booking may occupy several resources over one interval. Reserve all required resources together.",
    interfaces: "A retry can recover the confirmation for the same appointment without placing another hold."
  },
  "design-ferry-standby": {
    data: "Record standby order, temporary capacity holds and actual boarding separately.",
    interfaces: "When boarding status is uncertain, the gate needs an explicit reconciliation policy before giving away that space."
  },
  "design-device-firmware": {
    data: "A device has a desired version and a measured boot state. Download success is weaker evidence than healthy operation.",
    interfaces: "The device can verify the artifact digest, version and hardware compatibility before installation."
  },
  "design-electric-metering": {
    data: "Meter epochs distinguish resets from consumption. Bind each reading interval to its tariff and correction history.",
    interfaces: "An adjusted bill should identify the earlier version, corrected readings and resulting difference."
  },
  "design-bike-lane-sensors": {
    data: "Use the location assignment effective when a sensor observed the interval, even after the device moves.",
    interfaces: "A sensor can retry the same boot epoch and sequence number after reconnect. An acknowledgment names that batch so a retransmission cannot count it twice."
  },
  "design-ticket-reservations": {
    data: "A seat has one active owner or hold at a given time. Final sale must verify hold ownership.",
    interfaces: "The same hold request returns the same seat, expiry and receipt, subject to the stated lifetime."
  },
  "design-webhook-delivery": {
    data: "Store one logical delivery per subscriber and event, with a history of its individual attempts. One shop\u2019s timeout leaves other shops\u2019 acknowledgments intact.",
    interfaces: "Receivers can authenticate the message and deduplicate repeated deliveries with the same event ID."
  },
  "design-file-sync": {
    data: "A file needs a stable identity across renames. A path alone cannot distinguish two concurrent edits.",
    interfaces: "An upload identifies its base version. If two offline edits conflict, retain both texts and let the user choose how to resolve them."
  },
  "design-chat": {
    data: "A message ID can identify a client retry while a conversation position defines delivery order.",
    interfaces: "If a send times out, the same message ID should recover the accepted position without posting another copy."
  },
  "design-autocomplete": {
    data: "Separate suggestion counts from the current policy that excludes blocked phrases.",
    interfaces: "Normalize the prefix consistently and permit an empty list when no allowed suggestion remains."
  },
  "design-metrics": {
    data: "Raw samples and rollups need units, time buckets, grouping keys and retention periods.",
    interfaces: "Define query boundaries and aggregation so neighboring time windows do not double-count the boundary sample."
  },
  "design-job-queue": {
    data: "Each claim has an attempt identity. Late work cannot commit after a replacement attempt takes ownership.",
    interfaces: "An accepted cancellation before claim prevents a start. After claim, describe what acknowledgment means."
  },
  "design-feature-flags": {
    data: "A rule set has a published revision and rollback target. A client's evaluations should identify the rules in use.",
    interfaces: "Return the evaluated value with its revision so a stale client can explain a different result."
  },
  "design-video-transcoding": {
    data: "Bind each output segment and final manifest to a source revision and encoding profile.",
    interfaces: "Upload completion can start processing. Playback readiness requires a published playable output."
  },
  "design-ride-dispatch": {
    data: "A nearby-driver index suggests candidates. A separate authoritative assignment prevents double booking.",
    interfaces: "An acceptance after offer expiry needs a definite result before either party treats the ride as assigned."
  },
  "design-build-cache": {
    data: "The action key describes inputs and execution settings. The output digest identifies verified bytes.",
    interfaces: "A cache hit must resolve the requested action to a complete verified artifact before the build uses it."
  },
  "design-calendar-availability": {
    data: "Free intervals depend on the underlying event revisions and all required participants or resources.",
    interfaces: "A suggested slot can become stale. Confirm current availability before returning a booking."
  },
  "design-split-payments": {
    data: "A ledger can record the full captured amount, allocations and rounding remainder under one operation.",
    interfaces: "Identical retries reuse an allocation receipt. Different split terms with the same key are a conflict."
  },
  "design-search-index": {
    data: "Keep document versions and deletion markers so a late indexing task cannot restore an obsolete document.",
    interfaces: "Filter hits by current access. Return fewer results or fetch more candidates if every top hit is private."
  },
  "design-stream-joins": {
    data: "Track accepted versions for both inputs so a correction can retract an old contribution.",
    interfaces: "An updated aggregate should identify the window and revision it replaces."
  },
  "design-package-registry": {
    data: "Publishing an immutable name and version should atomically bind a verified digest.",
    interfaces: "The same version and digest can recover a receipt. A different digest for that version needs a conflict."
  },
  "design-collaborative-text": {
    data: "An older edit needs stable operation identity and enough document history to interpret its original position.",
    interfaces: "A reconnect response identifies accepted edits so the client can avoid duplicating previously applied operations."
  },
  "design-backup-restore": {
    data: "A usable restore point needs a consistent snapshot and the required contiguous log range.",
    interfaces: "A restore can report validation progress before declaring a recovered database ready for use."
  },
  "design-transit-arrivals": {
    data: "Bind a vehicle observation to a dated trip and stop sequence. A route number alone can be ambiguous.",
    interfaces: "Publish the trip, stop and observation age with the estimate so a client can distinguish stale predictions."
  },
  "design-inventory-transfer": {
    data: "Source and destination entries refer to one transfer with separate shipped and received quantities.",
    interfaces: "A repeated scan should confirm its previous effect. Reusing its ID for another item needs a conflict."
  },
  "design-cold-start-recommendations": {
    data: "Track eligible candidates, actual impressions and later feedback separately. A hidden row is not an observed rejection.",
    interfaces: "Record an impression when the particular track is shown, with its list position and request identity."
  },
  "design-ad-frequency": {
    data: "A slot with an unconfirmed display must remain reserved for the entire uncertainty window.",
    interfaces: "Bind each single-use permit to a viewer, campaign and latest allowed display time."
  },
  "design-two-sided-discovery": {
    data: "A cached search result is evidence of earlier availability. The seller\u2019s current pause and budget govern admission.",
    interfaces: "If the seller has paused, the invitation cannot consume capacity and the buyer can be offered alternatives."
  },
  "design-federated-ranking": {
    data: "Keep source identity, canonical result identity and the ordering for the search session.",
    interfaces: "If the first page freezes an ordered result window, its cursor refers to that window. A live search needs a different rule to prevent duplicates across pages."
  },
  "design-game-rejoin": {
    data: "Persist current controller generation and accepted input position for the match player.",
    interfaces: "A reconnect returns the generation, accepted input position and a snapshot or replay range."
  },
  "design-season-leaderboard": {
    data: "Keep versioned race history so corrected event times can change tie order even if total points stay the same.",
    interfaces: "A page of ranks and neighbors should describe one board revision across all affected positions."
  },
  "design-coupon-campaign": {
    data: "Bind cart and pricing revisions to the quote. Track authorized payments against their campaign reservations.",
    interfaces: "A changed cart may need a fresh quote. Confirm any increased payable price before settling it."
  },
  "design-abuse-report-triage": {
    data: "Keep each reporter\u2019s evidence distinct even when many reports share a content revision and allegation.",
    interfaces: "A receipt belongs to one reporter and exposes only their permitted status."
  },
  "design-experiment-allocation": {
    data: "Bind the assignment to an experiment revision and randomization unit. Record exposure separately.",
    interfaces: "Return the assigned variant and revision to the renderer. A successful assignment alone does not establish exposure."
  },
  "design-telescope-time": {
    data: "A scheduled slot and actual exposure are separate records. Weather can invalidate an approved plan.",
    interfaces: "Define what observation or instrument evidence marks an exposure as accepted."
  },
  "design-fare-capping": {
    data: "Calculate against the fare rules effective for the trip and carry forward corrected journey history.",
    interfaces: "Identify each uploaded tap so replaying an offline batch cannot charge a passenger twice."
  },
  "design-research-notebooks": {
    data: "A figure can reference the exact notebook, dependencies, data snapshot and run that produced it.",
    interfaces: "A rerun request should identify pinned inputs so a reader can distinguish replication from running new data."
  },
  "design-field-surveys": {
    data: "Distinguish an absent field from an unanswered question in the form schema used for that observation.",
    interfaces: "A durable receipt for a specific revision lets the tablet retire its local upload safely."
  },
  "design-model-promotion": {
    data: "An evaluated bundle includes model, preprocessing and test evidence. Promotion should name that immutable bundle.",
    interfaces: "A replica acknowledgment identifies which complete bundle is actually serving requests."
  },
  "design-sensor-calibration": {
    data: "A calibration revision associates a formula, units, effective period and affected sensor with raw measurements.",
    interfaces: "A historical query should specify the calibration view needed to reproduce the earlier result."
  },
  "design-vehicle-map-matching": {
    data: "Link inferred road positions to input observations and the exact map and inference revision.",
    interfaces: "A corrected route should identify the earlier result it supersedes."
  },
  "design-annotation-revisions": {
    data: "An anchor can retain the quoted text and source revision when its original passage disappears.",
    interfaces: "Moving an annotation should identify the old anchor and the proposed target for explicit confirmation."
  },
  "design-live-captions": {
    data: "Keep a source caption revision with each translation so a late translation cannot replace a newer correction.",
    interfaces: "A subscriber can replay from a known sequence or receive a fresh snapshot after a gap."
  }
};

// ../shared/design/predictions.json
var predictions_default = {
  "design-link-aliases": {
    statement: "A browser caches a redirect for ten minutes without rechecking it. Disabling the link at the server guarantees that browser stops redirecting within one minute.",
    expected: false,
    explanation: "A visitor can reuse the redirect for the remaining cache lifetime. Every cache that can issue a redirect must honor the one-minute deadline."
  },
  "design-request-admission": {
    statement: "Two gateways each receive a different request from the same customer. With one token left and no refill, the service may admit at most one request.",
    expected: true,
    explanation: "Admitting both requests would spend two tokens. An atomic debit or a single spendable token assigned to one gateway keeps the shared total within quota."
  },
  "design-notification-delivery": {
    statement: "The provider timed out. The sender can now record that the notification never reached the recipient.",
    expected: false,
    explanation: "A provider can accept a message and lose its reply. Until a receipt or a status lookup confirms the outcome, mark the delivery as uncertain."
  },
  "design-following-feed": {
    statement: "A timestamp alone breaks a tie between two posts published at the same instant.",
    expected: false,
    explanation: "Two equal timestamps leave both posts tied. Sorting by a stable post ID after the timestamp gives pagination a repeatable order."
  },
  "design-object-vault": {
    statement: "A successful upload can survive a lost confirmation if the client can look up the committed manifest by upload ID.",
    expected: true,
    explanation: "A client that loses a completion receipt can ask for the result of that upload ID before sending more bytes."
  },
  "design-proxy-auctions": {
    statement: "When two maxima tie, comparing timestamps from the bidders\u2019 phones always identifies the first accepted bid.",
    expected: false,
    explanation: "Apply the published tie rule at the authoritative bid sequencer. Replaying accepted bid records then reproduces the winner without relying on client clocks."
  },
  "design-retail-returns": {
    statement: "A customer has one shirt left to return. Even with two distinct request IDs, the store and mail portal may authorize only one return for that shirt.",
    expected: true,
    explanation: "Both requests draw from the same order line. Deduplicating by request ID catches retries, but an atomic quantity check prevents two distinct claims on one shirt."
  },
  "design-restaurant-waitlist": {
    statement: "Both hosts saw the same empty table at 7 p.m. That observation alone reserves it for whichever party each host selects.",
    expected: false,
    explanation: "Neither observation changes the table state. A reservation must succeed against its current state before either host confirms the offer."
  },
  "design-podcast-editions": {
    statement: "A saved offset of 20 minutes always resumes the same passage after the publisher removes a two-minute introduction.",
    expected: false,
    explanation: "After removing the first two minutes, the passage formerly at minute 20 begins at minute 18. The saved offset needs its edition or a conversion between editions."
  },
  "design-localization-releases": {
    statement: "Approving French text for the old placeholder schema does not establish that it works with a changed app schema.",
    expected: true,
    explanation: "Validate placeholder names and types against a versioned message schema. Serve the last compatible bundle to clients using an older schema."
  },
  "design-marketplace-disputes": {
    statement: "Replacing an uploaded file after a ruling must still leave the reviewed evidence identifiable.",
    expected: true,
    explanation: "Attach the reviewed immutable file version to the decision. A later upload becomes separate evidence and leaves the original review reproducible."
  },
  "design-baggage-custody": {
    statement: "A late scan of a reused tag belongs to its latest journey because it arrived after the new journey began.",
    expected: false,
    explanation: "Combine the tag with journey identity and the assignment interval. Hold ambiguous scans for reconciliation instead of attributing them by arrival date."
  },
  "design-recall-notices": {
    statement: "Expanding the affected lot range can require contacting customers who received no notice in the previous revision.",
    expected: true,
    explanation: "Compare affected purchases with the prior notice revision. Record recipients and delivery attempts per revision to reach newly affected customers and relay material changes."
  },
  "design-library-loans": {
    statement: "An expired hold can always be honored, even after its only license was lent to another reader.",
    expected: false,
    explanation: "If all ten licenses are occupied, honoring that old offer would create an eleventh active loan. Check the current offer and license together before confirming."
  },
  "design-loyalty-redemption": {
    statement: "Two distinct checkout IDs are sufficient proof that both redemptions can spend the same last ten points.",
    expected: false,
    explanation: "Commit each redemption against the current ledger balance with a unique operation ID. A losing request can show the updated balance without spending twice."
  },
  "design-group-purchases": {
    statement: "To charge the group consistently, a service must decide whether a quantity change took effect before or after closure.",
    expected: true,
    explanation: "Order membership changes and closure at one authoritative decision point. Freeze the qualifying membership revision before charging buyers."
  },
  "design-event-admission": {
    statement: "Two disconnected gates can each accept every valid ticket and still guarantee the same ticket is used only once.",
    expected: false,
    explanation: "Both gates can see a valid ticket before either learns of the other scan. Prevent a second admission through a shared decision or disjoint offline gate assignments."
  },
  "design-moderation-appeals": {
    statement: "Reversing one removal does not by itself clear another active restriction on the same post.",
    expected: true,
    explanation: "Resolve the challenged action by ID and recompute visibility from all active restrictions. Reversing one decision need not restore public access."
  },
  "design-digital-gifts": {
    statement: "Sending a replacement invitation must create a second redeemable gift.",
    expected: false,
    explanation: "Give the unclaimed gift one current invitation generation. Atomically consume that generation during redemption and reject a replaced invitation."
  },
  "design-course-prerequisites": {
    statement: "An admission record can keep the rule revision and transcript evidence used before a later correction.",
    expected: true,
    explanation: "Pin the rule and evidence used for admission. Evaluate the correction under an explicit review policy and retain the reason for any enrollment change."
  },
  "design-tournament-brackets": {
    statement: "A retried promotion for the same match result should fill the next empty slot as well as the first.",
    expected: false,
    explanation: "Identify promotion by its source match and result revision. An identical replay reuses the destination slot. Corrections require an explicit bracket revision."
  },
  "design-home-exchanges": {
    statement: "Agreeing to last week\u2019s proposed dates does not demonstrate acceptance of revised dates.",
    expected: true,
    explanation: "Changing the dates changes the terms. Each household in the two- or three-home exchange must accept that same proposal revision before confirmation."
  },
  "design-media-claims": {
    statement: "A rights decision made for one territory establishes the same rights for all countries.",
    expected: false,
    explanation: "Rights can differ by country and by date for the same recording. A decision for one country establishes only the rights covered by that claim."
  },
  "design-sports-stat-corrections": {
    statement: "Receiving the first version of a goal after its correction is sufficient reason to revert the score.",
    expected: false,
    explanation: "Apply monotonic revisions per play and fetch a snapshot on a missing dependency. Receiving the older play later must not undo its correction."
  },
  "design-community-grants": {
    statement: "A voter may replace a ballot without increasing the number of votes counted for that voter.",
    expected: true,
    explanation: "Serialize accepted replacements for that resident and election. A receipt identifies the accepted ballot version used in the closing snapshot."
  },
  "design-container-registry": {
    statement: "Remembering how many bytes arrived is sufficient to verify the final layer\u2019s content digest.",
    expected: false,
    explanation: "Different layers can have exactly the same length. The resume offset tells the client where to continue, while a digest of the complete bytes verifies the content."
  },
  "design-test-scheduling": {
    statement: "Giving an urgent test the highest queue priority immediately makes a busy, nonpreemptible machine available.",
    expected: false,
    explanation: "Reserve some capacity for short or interactive work, or use a scheduler with bounded preemption. Queue priority alone cannot interrupt an occupied machine."
  },
  "design-code-search": {
    statement: "Including the indexed commit in a result lets a reader distinguish an old branch snapshot from the current branch head.",
    expected: true,
    explanation: "Bind the query to an indexed commit and label it. Build the new branch index separately so old and new commit matches cannot mix silently."
  },
  "design-change-data-capture": {
    statement: "A snapshot with no corresponding log position is enough to guarantee a gap-free handoff to live changes.",
    expected: false,
    explanation: "Take a consistent snapshot with a known log position. Apply subsequent records from that position and deduplicate on replay."
  },
  "design-data-backfills": {
    statement: "Keeping readers on the last complete release can prevent a failed partition from leaking a mixed-version result.",
    expected: true,
    explanation: "Keep readers on the last complete release until the new manifest includes every required partition. Retry only the failed units against pinned inputs."
  },
  "design-data-erasure": {
    statement: "A retried deletion of a closed account should automatically erase a new account that reused its public name.",
    expected: false,
    explanation: "The deletion applies to the original account identity and its records. Reusing a name creates no authority to erase a later account with a different identity."
  },
  "design-schema-registry": {
    statement: "Two independently compatible edits based on the same old schema may need another check before both can publish.",
    expected: true,
    explanation: "Compare the expected base version at publish time. Validate the losing edit against the winning schema before accepting it as a later revision."
  },
  "design-audit-trail": {
    statement: "If one operator can replace both an audit log and every digest used to verify it, those digests alone prove the original log stayed intact.",
    expected: false,
    explanation: "The operator can recalculate the digests after editing the records. An independently retained checkpoint lets the reviewer compare the log with a value the operator cannot replace."
  },
  "design-data-lineage": {
    statement: "A missing input record can leave the provenance incomplete even though an output was successfully produced.",
    expected: true,
    explanation: "Record the output identity immediately and mark the missing input evidence. Reconcile it from trusted execution records when they arrive."
  },
  "design-distributed-cron": {
    statement: "Identical wall-clock text is always a unique occurrence key when clocks move back in autumn.",
    expected: false,
    explanation: "A local time such as 01:30 can occur twice with different UTC offsets. If the schedule runs twice, include the instant or occurrence number in its key."
  },
  "design-analytics-ingest": {
    statement: "To retry only the missing rows of a partly accepted batch, the sender must be able to tell which rows still need delivery.",
    expected: true,
    explanation: "A response can identify accepted rows, rejected rows, or an accepted prefix when order is guaranteed. A count alone is ambiguous when acceptance can occur out of order."
  },
  "design-dataset-versions": {
    statement: "Switching the manifest before the last required shard arrives still guarantees readers can open every file in the release.",
    expected: false,
    explanation: "Keep the previous manifest active. Verify all new shards before atomically binding the public version to the new manifest."
  },
  "design-offline-maps": {
    statement: "Map tiles and their routing index can become inconsistent if a partially downloaded region becomes active.",
    expected: true,
    explanation: "Stage new tiles with their matching routing index. Switch the active manifest only after validating the complete region and retain its previous version through recovery."
  },
  "design-geospatial-alerts": {
    statement: "A narrow alert region extends from 179\xB0 east across the date line to 179\xB0 west. Using the interval from \u2212179\xB0 to 179\xB0 selects that narrow strip.",
    expected: false,
    explanation: "That interval selects most of the globe and excludes points nearest \xB1180\xB0. Split the intended strip at the date line or use a longitude interval that wraps."
  },
  "design-online-features": {
    statement: "A feature missing from the store proves its measured value is zero.",
    expected: false,
    explanation: "A missing entry may mean the pipeline has no observation for that customer. A measured zero records a real observation. The model needs an explicit missing-value policy."
  },
  "design-key-rotation": {
    statement: "During a planned overlap, the database can allow the old and new credentials while services switch to the new version.",
    expected: true,
    explanation: "The overlap gives clients time to reconnect with the new credential. Track adoption and end the old credential\u2019s authority at the announced deadline."
  },
  "design-dns-resolver": {
    statement: "An upstream timeout proves that the requested domain does not exist.",
    expected: false,
    explanation: "A timeout says the resolver received no answer before its deadline. A negative answer requires evidence from DNS or a still-valid cached negative response."
  },
  "design-certificate-issuance": {
    statement: "Knowing that two orders share a domain is sufficient to return either order\u2019s certificate to either caller.",
    expected: false,
    explanation: "Bind issuance and retrieval to the authorized account, order and key fingerprint. Domain equality alone cannot identify the correct order."
  },
  "design-release-signing": {
    statement: "Changing the artifact bytes can invalidate the approvals even if the file name and release tag stay the same.",
    expected: true,
    explanation: "Sign approvals over a concrete artifact digest and policy revision. A changed digest starts a new approval set before the signing service can release it."
  },
  "design-privacy-budgets": {
    statement: "A retry can generate another independently randomized answer without affecting privacy exposure because the query text is identical.",
    expected: false,
    explanation: "Independent noise draws for the same query can be combined to estimate the answer more precisely. Replaying the original release avoids exposing another draw."
  },
  "design-database-resharding": {
    statement: "A target that has a snapshot may still need subsequent writes before it can safely take ownership.",
    expected: true,
    explanation: "Resume from the recorded snapshot boundary and apply changes through a verified cutover position. Move write ownership only after the target reaches that position."
  },
  "design-resumable-ingest": {
    statement: "A client may replace a confirmed part with different bytes under an identical retry without changing the final upload.",
    expected: false,
    explanation: "Bind the part number to its checksum in the upload session. Reject a conflicting retry or require an explicit versioned replacement before finalization."
  },
  "design-log-search": {
    statement: "Indexing one million distinct customer field values uses the same index space as indexing just one repeated value because the tenant pays a flat fee.",
    expected: false,
    explanation: "The billing plan does not change index work. Distinct values require distinct keys or dictionary entries, with storage and lookup costs that a tenant limit can bound."
  },
  "design-regional-failover": {
    statement: "The old primary can return with an acknowledged order that the promoted region never received.",
    expected: true,
    explanation: "Asynchronous replication leaves a window before remote persistence. Fence the returning writer and reconcile the missing interval before restoring normal service."
  },
  "design-incident-paging": {
    statement: "An acknowledgment for last week\u2019s incident can safely silence a new incident that has the same alert title.",
    expected: false,
    explanation: "The same title can describe two separate outages. Bind acknowledgment to the incident identity and escalation state so a delayed response cannot silence a new page."
  },
  "design-distributed-id": {
    statement: "After losing its counter, a tablet can accidentally generate an ID it already used if it starts the counter again in the same device namespace.",
    expected: true,
    explanation: "The same namespace and counter produce the same ID. Preserve the counter durably or establish a fresh namespace before restarting it."
  },
  "design-quota-allocation": {
    statement: "An upload can accept unlimited extra bytes after its reservation is full without risking a hard workspace quota.",
    expected: false,
    explanation: "Meter accepted bytes before durable storage. Reserve additional capacity atomically or stop at the original limit and release unused headroom."
  },
  "design-time-travel-ledger": {
    statement: "A backdated correction can change an effective balance today while preserving what the system knew yesterday.",
    expected: true,
    explanation: "Record both effective time and recording time. A stable sequence breaks ties while the query\u2019s knowledge cutoff determines which entries were visible."
  },
  "design-distributed-tracing": {
    statement: "A missing span proves that the application did not perform that operation.",
    expected: false,
    explanation: "Missing telemetry can mean sampling, delay or loss. It does not prove that the application skipped an operation."
  },
  "design-device-configuration": {
    statement: "A rollback can be a new desired-state generation containing an older known-good payload.",
    expected: true,
    explanation: "Publish rollback as a newer desired-state generation pointing to known-good settings. The device can accept the higher generation despite the older payload."
  },
  "design-blob-dedup": {
    statement: "Removing one customer\u2019s reference always permits physical deletion of the shared bytes.",
    expected: false,
    explanation: "Verify both digests, claim one immutable blob and attach each owner\u2019s reference. Reclamation waits until no live references remain."
  },
  "design-traffic-replay": {
    statement: "A replay may safely send an original production order ID downstream even if the staging create request returned a different ID.",
    expected: false,
    explanation: "Capture the staging response and map its order ID to the original trace identity. Rewrite dependent requests inside the isolated replay environment."
  },
  "design-sql-proxy": {
    statement: "A dropped database connection immediately after commit proves that the transaction rolled back.",
    expected: false,
    explanation: "A durable request ID written in the transaction lets the client look up its outcome. A disconnected session alone cannot establish that the transaction rolled back."
  },
  "design-ip-address-pools": {
    statement: "Enough free individual addresses always guarantee an aligned contiguous prefix of the requested size.",
    expected: false,
    explanation: "A single prefix needs a contiguous, aligned address range. Track free ranges and merge compatible neighbors before promising a block."
  },
  "design-fenced-leases": {
    statement: "A coordinator has granted generation 42, but an instrument still accepts generation 41. A delayed command from the former owner can still reach the instrument and take effect.",
    expected: true,
    explanation: "Updating the coordinator alone leaves the instrument\u2019s acceptance rule unchanged. Install generation 42 at the instrument and confirm that it rejects older commands."
  },
  "design-network-policy-rollout": {
    statement: "A proposed routing change validated against yesterday\u2019s configuration is automatically safe to apply after a concurrent edit.",
    expected: false,
    explanation: "Compare the live configuration version with the validated base before applying the change. Recompute and validate the proposed change when the base differs."
  },
  "design-cdn-purge": {
    statement: "A delayed fill can republish stale content if the cache accepts a fill from before a completed invalidation.",
    expected: true,
    explanation: "An older in-flight fetch can finish after the purge. Tag each fill with its starting generation and discard its result if that generation has since been invalidated."
  },
  "design-service-discovery": {
    statement: "Replaying only new changes repairs a client that missed removals outside the retained change log.",
    expected: false,
    explanation: "Replace local state with a complete snapshot at a known revision. Subscribe to changes after that revision before publishing the rebuilt directory."
  },
  "design-edge-routing": {
    statement: "Routing changes can take time to converge, so a region may need local admission limits during overload.",
    expected: true,
    explanation: "Use local admission limits at the affected region while routing weights converge. Reserve headroom elsewhere and bound retries to avoid amplifying the surge."
  },
  "design-tcp-load-balancer": {
    statement: "Reassigning an established connection to any healthy backend always preserves its TCP state.",
    expected: false,
    explanation: "The new backend generally lacks the sequence numbers and socket state negotiated by the old endpoint. A healthy process alone cannot continue that established connection."
  },
  "design-erasure-repair": {
    statement: "A returning fragment must match the live stripe generation before it counts toward restored redundancy.",
    expected: true,
    explanation: "Use the committed stripe generation and repair manifest to identify live fragments. Verify placement before counting the returning copy or deleting the replacement."
  },
  "design-volume-snapshots": {
    statement: "A snapshot can acknowledge success and immediately reclaim a block that a retained snapshot still references.",
    expected: false,
    explanation: "Commit the snapshot root and all referenced data before acknowledgment. Defer reclaiming old blocks until no retained root can reach them."
  },
  "design-cluster-autoscaling": {
    statement: "More nodes of the wrong hardware class will necessarily allow a hardware-constrained job to run.",
    expected: false,
    explanation: "Check hardware, quota, zone and placement constraints before requesting nodes. Offer another eligible zone or report the unsatisfied constraint."
  },
  "design-spot-checkpoints": {
    statement: "A newer partial checkpoint can be less useful for recovery than the previous complete compatible checkpoint.",
    expected: true,
    explanation: "Publish a completion manifest only after all checkpoint parts are durable and verified. Restart from the most recent complete compatible checkpoint."
  },
  "design-transit-peering": {
    statement: "Approval to peer two private networks automatically authorizes exporting a default route through a third network.",
    expected: false,
    explanation: "Match proposed exports against the prefixes and network identities that both owners approved. Reject the default route unless the approved agreement explicitly permits it."
  },
  "design-volume-attach": {
    statement: "Before granting another host write access, the storage target needs to enforce which attachment generation currently owns the volume.",
    expected: true,
    explanation: "Read the storage authority\u2019s current fence generation. Resume the recorded operation at that generation before allowing a new host to write."
  },
  "design-storage-tiering": {
    statement: "Restoring an older object by name should overwrite any newer version that was published under the same name.",
    expected: false,
    explanation: "Bind the restore ticket to an immutable object version. Publish restored bytes for that version and leave the newer name binding intact."
  },
  "design-network-bandwidth": {
    statement: "Equal bytes per second always impose equal packet-processing costs for tenants sending different packet sizes.",
    expected: false,
    explanation: "Track per-tenant packet processing as well as bytes. Separate packet or CPU limits prevent equal byte shares from creating unequal processing load."
  },
  "design-multi-tenant-egress": {
    statement: "A NAT gateway can exhaust available port mappings even while its byte throughput remains below the link limit.",
    expected: true,
    explanation: "Estimate concurrent translations per external address and destination tuple. Add address capacity or reuse connections before available source ports are exhausted."
  },
  "design-time-sync": {
    statement: "Half the measured round-trip time gives an exact one-way delay when the forward and return paths are asymmetric.",
    expected: false,
    explanation: "A midpoint estimate assumes symmetric delay. Record uncertainty, reject unsuitable samples, and avoid promising tighter time order than observations support."
  },
  "design-rolling-node-upgrades": {
    statement: "A rebooted machine answering health probes proves all partition replicas have regained their required redundancy.",
    expected: false,
    explanation: "Wait for the correct software revision, healthy replicas and restored redundancy. A responding agent alone does not restore the availability budget."
  },
  "design-shuffle-service": {
    statement: "Two successful speculative map attempts can double a reducer\u2019s contribution if it accepts both for one partition.",
    expected: true,
    explanation: "Each speculative attempt computes the same logical map partition. Reading both adds its contribution twice. Select one committed attempt per partition."
  },
  "design-packet-capture": {
    statement: "An empty interval in a capture proves that the network carried no traffic during the handoff.",
    expected: false,
    explanation: "During migration a packet can traverse a host outside the collector\u2019s active interval, or the collector can drop a sample. An empty trace cannot distinguish those cases."
  },
  "design-power-capping": {
    statement: "A local controller may have to enforce a safe rack limit before a new central allocation arrives.",
    expected: true,
    explanation: "Local controllers enforce safe limits immediately using a shedding priority. The slower central allocator can redistribute the reduced capacity afterward."
  },
  "design-multicast-distribution": {
    statement: "Sending a separate repair to each of 4,000 clients for the same gap uses no more shared link capacity than sending one multicast repair.",
    expected: false,
    explanation: "Separate repairs copy the same bytes across the shared link many times. Aggregate the requests and budget repair traffic alongside live updates."
  },
  "design-matchmaking": {
    statement: "All players accepting an offer proves that a game server is available for that match.",
    expected: false,
    explanation: "Reserve a server before confirming the match, or let a failed reservation dissolve the offer while preserving waiting priority for players who accepted."
  },
  "design-cold-chain": {
    statement: "A corrected temperature observation can invalidate a previously confirmed continuous excursion.",
    expected: true,
    explanation: "Recompute the continuous interval from versioned readings and issue a correction tied to the earlier report. Retain both reports and their supporting data."
  },
  "design-watch-parties": {
    statement: "Applying play and seek commands in local arrival order guarantees the same position on every device.",
    expected: false,
    explanation: "Serialize commands against the room timeline revision. Share an accepted position and server-time anchor so delayed clients can derive current playback."
  },
  "design-airport-gates": {
    statement: "A scheduled departure time is sufficient evidence that the previous aircraft has physically cleared the gate.",
    expected: false,
    explanation: "A schedule predicts when an aircraft should leave. It can still occupy the gate after that time, so crews need a current clearance or observed departure."
  },
  "design-electric-demand": {
    statement: "A device agreeing to curtail consumption proves that it delivered the promised reduction.",
    expected: false,
    explanation: "Track commitments separately from metered use. Compare observed use with the agreed baseline and report uncertainty when telemetry is missing."
  },
  "design-instrument-time": {
    statement: "An overrun can keep an instrument physically occupied after the next reservation begins.",
    expected: true,
    explanation: "Keep the instrument occupied until an authoritative stop. Revise the queue using remaining setup time and make the priority start conditional on release."
  },
  "design-word-games": {
    statement: "Scores from two puzzle revisions are necessarily comparable even if one revision accepts a different set of answers.",
    expected: false,
    explanation: "Pin each attempt to the puzzle and scoring revision. Recompute compatible attempts from retained evidence or publish separate standings when scores cannot be compared."
  },
  "design-irrigation": {
    statement: "Having enough daily water volume guarantees a canal can carry two simultaneous high-flow allocations.",
    expected: false,
    explanation: "Volume limits total water over the day. The shared canal also has an instantaneous flow limit. Two farms can stay below their daily allowances and exceed that flow together."
  },
  "design-bike-rentals": {
    statement: "A lost unlock response proves the bike is still locked and can be offered to another rider.",
    expected: false,
    explanation: "A durable unlock command ID and observed dock state let the station reconcile the rental. Keep an uncertain bike unavailable until its state is confirmed."
  },
  "design-elevator-dispatch": {
    statement: "Reassigning a waiting hall call does not transfer responsibility for people already inside a car.",
    expected: true,
    explanation: "Reassign waiting hall calls after the loss threshold. The original car retains responsibility for onboard passengers through its independent safety controller."
  },
  "design-grocery-substitutions": {
    statement: "Approval for one substitute at a stated price authorizes any later price for that item.",
    expected: false,
    explanation: "Bind approval to the item, quantity and agreed price or ceiling. A price above that ceiling requires renewed consent or the fallback choice."
  },
  "design-charger-network": {
    statement: "Subtracting a reading before meter replacement from a reading after replacement always yields billable energy.",
    expected: false,
    explanation: "Calculate differences within each uninterrupted meter epoch. Reconcile the missing interval from trustworthy records or flag that portion for review."
  },
  "design-classroom-seating": {
    statement: "Moving one student can make another assignment invalid if both depend on the same accessible desk.",
    expected: true,
    explanation: "Fix valid assignments where possible and solve the affected seats against hard accommodation constraints. Publish a revision and notify the students whose seats moved."
  },
  "design-appointments": {
    statement: "An increase to a cleaning buffer guarantees all existing room bookings still fit.",
    expected: false,
    explanation: "Recalculate future room availability using the new buffer. Flag existing conflicts for staff and preserve booked visits until an explicit change is agreed."
  },
  "design-ferry-standby": {
    statement: "Scanning a vehicle\u2019s ticket at the gate proves the vehicle physically boarded the ferry.",
    expected: false,
    explanation: "Track the scan separately from physical loading. Reassign the space after a departure official confirms its release and checks vehicle capacity."
  },
  "design-device-firmware": {
    statement: "A successful firmware download proves the device booted the new software and stayed healthy afterward.",
    expected: false,
    explanation: "The bytes may have arrived even if the device failed to install or boot. Check the running version and observe restart rates before widening the rollout."
  },
  "design-electric-metering": {
    statement: "For two nonoverlapping installations with matching units and valid start and end readings, the household\u2019s usage is the sum of the two within-meter differences.",
    expected: true,
    explanation: "Each pair measures usage against one counter. Adding those intervals avoids treating the replacement meter\u2019s starting value as a change in the old counter."
  },
  "design-bike-lane-sensors": {
    statement: "A sequence number reused after device replacement always identifies the same measurement as the previous device.",
    expected: false,
    explanation: "Use device identity, boot epoch and sequence to identify each reading. Deduplicate repeats within one epoch while admitting the new sequence after replacement."
  },
  "design-ticket-reservations": {
    statement: "A late payment approval guarantees a ticket even if the hold expired and another buyer now owns the seat.",
    expected: false,
    explanation: "The payment belongs to the expired hold and cannot reclaim another buyer\u2019s seat. Confirm the current hold before sale and reconcile the late approval separately."
  },
  "design-webhook-delivery": {
    statement: "Isolating a slow subscriber\u2019s retries can preserve delivery capacity for other subscribers.",
    expected: true,
    explanation: "A per-shop delivery queue with a concurrency limit prevents slow retries from consuming every available worker."
  },
  "design-file-sync": {
    statement: "A file\u2019s stable identity can survive a rename even if another client still refers to the old path.",
    expected: true,
    explanation: "A stable file ID survives a path change. Comparing the base content revision can distinguish a move from a conflicting content edit."
  },
  "design-chat": {
    statement: "Adding delivery workers automatically removes a bottleneck in the sequencer for one busy conversation.",
    expected: false,
    explanation: "A conversation sequencer can assign a position before fan-out. Parallel delivery can scale independently, but the sequencer must sustain that group\u2019s entire accepted write rate."
  },
  "design-autocomplete": {
    statement: "Merging half of the old prefix ranking with half of the new ranking guarantees a valid snapshot of either release.",
    expected: false,
    explanation: "Cache a prefix against an index version. Switching versions lets a region serve a complete old or new top list during refresh."
  },
  "design-metrics": {
    statement: "Late measurements must always count toward their arrival window even when the contract promises event-time averages.",
    expected: false,
    explanation: "Place the readings in their event-time window. Recompute its sum and count and mark the resulting revision for clients that cached it."
  },
  "design-job-queue": {
    statement: "A worker that lost its lease can safely commit just because its result arrived first.",
    expected: false,
    explanation: "Attach the job\u2019s current lease generation to each write. The destination validates that generation before committing its side effect."
  },
  "design-feature-flags": {
    statement: "Changing a rollout seed can change an account\u2019s assignment even if the configured percentage stays fixed.",
    expected: true,
    explanation: "Hash the stable account ID with the rollout identity and seed. Keeping both stable preserves assignment while a threshold controls coverage."
  },
  "design-video-transcoding": {
    statement: "Two workers producing the same segment must agree on source revision and encoding settings before their results are interchangeable.",
    expected: true,
    explanation: "Identify the segment by source revision, encoding settings and range. Publish a verified completed artifact under that identity before marking the task done."
  },
  "design-ride-dispatch": {
    statement: "Fresh location data proves that a driver has not already accepted another offer.",
    expected: false,
    explanation: "Location only shows where the driver was observed. Check the driver\u2019s current assignment and the offer\u2019s validity before confirming a booking."
  },
  "design-build-cache": {
    statement: "Identical source files guarantee identical build outputs when callers can change compiler flags.",
    expected: false,
    explanation: "Include toolchain and relevant flags in the build key. An undeclared input makes the output unsafe to reuse across builds until it is captured."
  },
  "design-calendar-availability": {
    statement: "A recurring 9 a.m. local meeting keeps the same UTC offset throughout daylight-saving changes in its named zone.",
    expected: false,
    explanation: "Expand each occurrence in its named local time zone, then convert that occurrence to UTC. Repeating a fixed UTC offset shifts local meetings."
  },
  "design-split-payments": {
    statement: "An explicit remainder rule can make cent-level allocations reproducible across retries.",
    expected: true,
    explanation: "Allocate integer minor units with a stable remainder rule and seller ordering. Save the allocation so a replay reproduces every ledger entry."
  },
  "design-search-index": {
    statement: "An indexing worker may reinsert a deleted document whenever its old job completes after the deletion.",
    expected: false,
    explanation: "Store the deletion revision and reject older writes. Retain the deletion marker through the allowed replay window."
  },
  "design-stream-joins": {
    statement: "A late matching event can revise a count for an earlier reporting date.",
    expected: true,
    explanation: "Choose the reporting date from the business event agreed in the contract. Retain join state long enough to revise that date after late arrivals."
  },
  "design-package-registry": {
    statement: "For one immutable version in one package namespace, two clients can legitimately receive different archive bytes from competing publishers.",
    expected: false,
    explanation: "A name and version bind to one verified digest in that namespace. The losing publish must report a conflict rather than changing bytes already promised to clients."
  },
  "design-collaborative-text": {
    statement: "A new snapshot alone always reveals where every unacknowledged edit from an old document should apply.",
    expected: false,
    explanation: "Restore a current snapshot and retain the identity or mapping required to reconcile pending operations. Surface a conflict when that mapping no longer exists."
  },
  "design-backup-restore": {
    statement: "A base snapshot plus the last log segment guarantees recovery even when an intermediate segment is missing.",
    expected: false,
    explanation: "Replay from a verified base only through a continuous sequence. A later independent complete snapshot can establish another valid recovery interval."
  },
  "design-transit-arrivals": {
    statement: "A delayed position update for the current trip may be valid history without being the latest live location.",
    expected: true,
    explanation: "Keep the latest accepted position for the current trip using observation time and sequence. A historical correction need not move the live marker backward."
  },
  "design-inventory-transfer": {
    statement: "Stock marked in transit can simultaneously be counted as available at both warehouses.",
    expected: false,
    explanation: "A conditional debit at the source commits only available units. In-transit units stay separate until the destination confirms the transfer."
  },
  "design-cold-start-recommendations": {
    statement: "An undisplayed track at the bottom of a list is evidence that the listener skipped it.",
    expected: false,
    explanation: "Link each skip to a played or displayed track. Treat undisplayed recommendations as unknown and reserve some eligible exposure for new music."
  },
  "design-ad-frequency": {
    statement: "A missing playback receipt frees the permit\u2019s slot immediately when the permitted display interval ends.",
    expected: false,
    explanation: "A missing receipt leaves a possible display anywhere in the permit interval. Hold that slot until a full cap window passes after the last permitted display."
  },
  "design-two-sided-discovery": {
    statement: "A cached search hit can still be visible after the seller pauses, even though a new invitation must be declined.",
    expected: true,
    explanation: "Recheck pause state and invitation capacity when admitting the invitation. A cached ranking may remain visible while its delivery action becomes unavailable."
  },
  "design-federated-ranking": {
    statement: "A search session with a frozen source set may omit a source that only responded after page one.",
    expected: true,
    explanation: "Freeze participating sources and a bounded merged order for that search session. A refreshed search can include the late source without disrupting earlier pages."
  },
  "design-game-rejoin": {
    statement: "A command from an old controller should be accepted if it arrives after the replacement device takes over.",
    expected: false,
    explanation: "Advance the player\u2019s control generation at the match authority. Reject old-generation commands and recover the new client from committed game state."
  },
  "design-season-leaderboard": {
    statement: "A corrected race timestamp can reverse a tie even when neither runner\u2019s final points change.",
    expected: true,
    explanation: "Recompute the earliest event time at which the corrected history reached the total. A tied runner can gain rank even when neither score changes."
  },
  "design-coupon-campaign": {
    statement: "A payment timeout alone proves the campaign reservation is free to spend on another checkout.",
    expected: false,
    explanation: "The payment may have settled despite the timeout. Keep the reserved discount until reconciliation establishes the payment outcome, or another checkout may spend the same campaign money."
  },
  "design-abuse-report-triage": {
    statement: "A post with ten times as many reports is necessarily ten times as likely to violate the rules.",
    expected: false,
    explanation: "Group duplicate allegations and prioritize severity plus independent evidence. Reserve review capacity for low-ranked samples to estimate what the queue misses."
  },
  "design-experiment-allocation": {
    statement: "Assigning a variant proves the participant actually saw it.",
    expected: false,
    explanation: "An assigned screen can fail to render or the buyer can leave before it appears. Record exposure when the UI actually displays the variant."
  },
  "design-telescope-time": {
    statement: "A free slot later in the night always compensates for an interrupted target observation regardless of its remaining visibility.",
    expected: false,
    explanation: "Model visibility and slew time explicitly. Record the displaced time and distinguish a recoverable booking from a target lost for the night."
  },
  "design-fare-capping": {
    statement: "A transaction number alone identifies a tap across every reader, including after readers reset their counters.",
    expected: false,
    explanation: "Scope transaction numbers to reader identity and reset epoch. Deduplicate each tap before recalculating the rider\u2019s cap in service-day order."
  },
  "design-research-notebooks": {
    statement: "A dependency name and version may be insufficient to reproduce a figure if the actual dependency artifact is unavailable.",
    expected: true,
    explanation: "Keep the exact dependency artifacts or a retained environment image alongside code, data and parameters. A package name alone cannot restore missing bytes."
  },
  "design-field-surveys": {
    statement: "Answers collected under renamed or redefined survey categories can always be pooled without a version mapping.",
    expected: false,
    explanation: "Retain the form version per response. Aggregate only categories with an explicit compatible mapping, and report the change of measurement."
  },
  "design-model-promotion": {
    statement: "Loading new model weights proves a replica is ready even if it still uses the old incompatible feature transform.",
    expected: false,
    explanation: "Publish weights, features and transforms as one versioned release. Mark a replica ready only after it loads and validates the entire release."
  },
  "design-sensor-calibration": {
    statement: "Overlapping calibration formulas can yield different results from the same raw reading.",
    expected: true,
    explanation: "Two formulas can assign different readings to the same raw input, such as a different offset. Store the calibration revision and resolve which formula applies to the sample time."
  },
  "design-vehicle-map-matching": {
    statement: "A gap between two location fixes proves which street the vehicle took when several routes fit the observations.",
    expected: false,
    explanation: "Represent alternative paths or an uncertain gap using observed fixes and travel constraints. Preserve confidence separately from the displayed best estimate."
  },
  "design-annotation-revisions": {
    statement: "An exact phrase occurring twice always identifies the intended new annotation target after an edit.",
    expected: false,
    explanation: "Anchor the comment to text identity, location and surrounding context. Ask for reattachment when several targets remain equally plausible."
  },
  "design-live-captions": {
    statement: "A snapshot with its revision can let a subscriber recover when it missed updates that are no longer available.",
    expected: true,
    explanation: "Send the latest segment snapshot and its revision. Apply newer sequenced changes from that point and discard older revisions."
  }
};

// ../shared/design/guided.mjs
var originalTraces = {
  "design-link-aliases": ["Visitor", "Redirect service", "Open /summer on a new phone"],
  "design-request-admission": ["API server", "Quota authority", "Check the last remaining request"],
  "design-notification-delivery": ["Sending service", "Notification service", "Accept a notification request"],
  "design-following-feed": ["Reader", "Feed service", "Fetch the next chronological page"],
  "design-object-vault": ["Uploader", "Object service", "Finish a resumable upload"]
};
function stage(key, title, prompt, context, check, reference) {
  return { key, title, prompt, context, check, reference };
}
function guidedStages(question) {
  const rubric = Object.fromEntries((question.rubric ?? []).map((row) => [row.key, row.prompt]));
  const requirements = question.requirements ?? [];
  const limits = question.constraints ?? [];
  const scenarios = question.scenarios ?? [];
  const firstGoal = requirements[0] || question.title;
  const catalogEntry = Object.hasOwn(interview_checks_default, question.id) ? interview_checks_default[question.id] : void 0;
  const reviewed2 = catalogEntry && question.revision === catalogEntry.revision && scenarios.includes(catalogEntry.scenario) ? catalogEntry : void 0;
  const example = reviewed2 ? stage_examples_default[question.id] : void 0;
  const diagram2 = question.starter_diagram;
  const trace = diagram2 ? [diagram2.source, diagram2.target, diagram2.label] : reviewed2 ? originalTraces[question.id] : void 0;
  const start = trace ? trace[0] + " \u2192 " + trace[1] + ": " + trace[2] : firstGoal;
  const followup = scenarios[1] || scenarios[0] || "One dependency misses its deadline. What can the caller observe?";
  const stages = [
    stage(
      "scope",
      "Scope",
      "Who uses this system, what must they accomplish, and what would you leave out?",
      question.brief_md?.split(/\n\s*\n/)[0] || question.title,
      rubric.requirements || "Which outcome does your design promise?",
      requirements.join("\n") || firstGoal
    ),
    stage(
      "data",
      "Data",
      "Which records do you need? Describe who may change them and what must stay true.",
      firstGoal,
      rubric.data || "Which record decides the outcome when two updates compete?",
      example?.data || rubric.data || firstGoal
    ),
    stage(
      "interfaces",
      "Interfaces",
      "Give one concrete request, command, or event. What does the caller learn from the response?",
      requirements[1] || firstGoal,
      rubric.api || "What can the caller rely on after success?",
      example?.interfaces || rubric.api || requirements[1] || firstGoal
    ),
    stage(
      "path",
      "Request path",
      "Trace this operation from start to finish. Use the board or describe the steps in order.",
      start,
      "Where does the system make the decision, and what does the caller observe?",
      "Start with this operation: " + start + ". " + (example?.interfaces || firstGoal)
    ),
    stage(
      "capacity",
      "Capacity and failures",
      rubric.capacity || "Estimate the load that changes your design. State your assumptions and units.",
      limits.join("\n") || firstGoal,
      scenarios[0] || followup,
      [rubric.failure_modes, limits[0]].filter(Boolean).join("\n") || followup
    ),
    stage(
      "review",
      "Review",
      reviewed2?.decision || followup,
      rubric.tradeoffs || "Choose one design decision and explain what would make you change it.",
      rubric.failure_modes || "What can a user observe if the operation fails?",
      reviewed2?.consequence || "Test your proposed guarantee against this case: " + followup
    )
  ];
  if (reviewed2 && predictions_default[question.id]) stages.at(-1).prediction = predictions_default[question.id];
  return stages;
}

// practice/design/studio.mjs
var main = document.querySelector("#main");
var notice = document.querySelector("#notice");
var esc = (value) => String(value).replace(
  /[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
);
var keyPrefix = document.documentElement.hasAttribute("data-friends-pilot") ? "iw.friends.design.v1." : "iw.design.v1.";
var kinds = [
  "Client",
  "Service",
  "Database",
  "Queue",
  "Cache",
  "External system"
];
var fresh = () => ({ nodes: [], edges: [], notes: {}, hints: 0 });
var briefs;
var brief;
var draft;
var timer;
var storageFailed = false;
var records = /* @__PURE__ */ new Map();
function announce(text) {
  clearTimeout(timer);
  notice.textContent = storageFailed ? text + " This tab holds your work. Browser storage is unavailable." : text;
  timer = setTimeout(() => notice.textContent = "", 4800);
}
function loadRecords() {
  try {
    for (let n = 0; n < localStorage.length; n++) {
      const key = localStorage.key(n);
      if (key?.startsWith(keyPrefix)) {
        try {
          records.set(key, JSON.parse(localStorage.getItem(key)));
        } catch {
        }
      }
    }
  } catch {
    storageFailed = true;
  }
}
function write2(key, value) {
  records.set(key, structuredClone(value));
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    storageFailed = true;
    const status = document.querySelector("#storage-note");
    if (status)
      status.textContent = "This tab holds your draft. Browser storage is unavailable.";
    announce("The browser could not save this change.");
  }
}
function rememberDesign() {
  const stage2 = guidedStages(brief)[draft.guide?.index ?? 0];
  const action = draft.workspace === "studio" ? "Open studio" : draft.guide?.finished ? "Review interview" : stage2?.title || "Continue design";
  rememberPractice({ kind: "design", id: brief.id, title: brief.title, action });
}
function save() {
  rememberDesign();
  write2(keyPrefix + brief.id, draft);
}
function history() {
  const prefix2 = keyPrefix + brief.id + ".checkpoint.";
  return Array.from(records.entries()).filter(([key]) => key.startsWith(prefix2)).map(([, v]) => v).sort((a, b) => b.time - a.time);
}
function checkpoint(label) {
  const id = crypto.randomUUID();
  write2(keyPrefix + brief.id + ".checkpoint." + id, {
    id,
    label,
    time: Date.now(),
    draft: structuredClone(draft)
  });
}
function preserveCurrent(label) {
  const current = JSON.stringify(draft);
  if (current !== JSON.stringify(fresh()) && !history().some((h) => JSON.stringify(h.draft) === current))
    checkpoint(label);
}
var list = (values) => "<ul>" + values.map((v) => "<li>" + esc(v) + "</li>").join("") + "</ul>";
var options = (nodes) => nodes.map(
  (n) => '<option value="' + esc(n.id) + '">' + esc(n.name) + "</option>"
).join("");
var librarySearch = "";
function matchingQuestions() {
  const normalize = (value) => value.toLowerCase().trim().replace(/[\s_-]+/g, " ");
  const query = normalize(librarySearch);
  return briefs.filter(
    (item) => normalize([item.title, item.id, ...item.tags].join(" ")).includes(query)
  );
}
function cards(questions) {
  return questions.map(
    (p) => '<a class="panel brief-card" href="#' + esc(p.id) + '"><p class="meta"><span class="difficulty">' + esc(p.difficulty) + "</span> \xB7 " + p.time_budget_minutes + " min</p><h2>" + esc(p.title) + '</h2><p class="topics">' + p.tags.map(esc).join(" \xB7 ") + '</p><span class="open">' + (records.has(keyPrefix + p.id) ? "Resume design" : "Open question") + " \u2192</span></a>"
  ).join("");
}
function library() {
  const matches = matchingQuestions();
  return '<section class="library"><div class="library-head"><div><h1>System design studio</h1><p>Choose a question. Draw your architecture and explain your decisions.</p></div></div><div class="filters"><label>Search system design questions<input id="design-search" type="search" placeholder="Title or topic" value="' + esc(librarySearch) + '"></label></div><p id="design-count" role="status">' + matchCount(matches) + '</p><div class="briefs">' + cards(matches) + "</div></section>";
}
function matchCount(matches) {
  if (!matches.length) return "No matching questions.";
  return librarySearch.trim() ? matches.length + " of " + briefs.length + " questions" : briefs.length + " questions";
}
function diagram() {
  const nodes = draft.nodes;
  if (!nodes.length) return "<p>Add a component to start your diagram.</p>";
  const columns = Math.min(3, nodes.length), width = columns * 180, height = Math.ceil(nodes.length / columns) * 108;
  const points = new Map(
    nodes.map((n, i) => [
      n.id,
      { x: i % columns * 180 + 90, y: Math.floor(i / columns) * 108 + 54 }
    ])
  );
  const lines = draft.edges.map((edge) => {
    const a = points.get(edge.from), b = points.get(edge.to);
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.min(
      dx ? 66 / Math.abs(dx) : Infinity,
      dy ? 24 / Math.abs(dy) : Infinity
    );
    return '<line x1="' + (a.x + dx * t) + '" y1="' + (a.y + dy * t) + '" x2="' + (b.x - dx * t) + '" y2="' + (b.y - dy * t) + '" stroke="var(--link)" stroke-width="2" marker-end="url(#arrow)"/>';
  }).join("");
  const boxes = nodes.map((n) => {
    const { x, y } = points.get(n.id);
    return "<g><title>" + esc(n.name) + '</title><rect x="' + (x - 65) + '" y="' + (y - 23) + '" width="130" height="46" rx="6" fill="var(--control)" stroke="var(--outline)"/><text x="' + x + '" y="' + (y - 1) + '" text-anchor="middle" class="node-label">' + esc(n.name.length > 15 ? n.name.slice(0, 14) + "\u2026" : n.name) + '</text><text x="' + x + '" y="' + (y + 15) + '" text-anchor="middle" class="node-type">' + esc(n.kind) + "</text></g>";
  }).join("");
  return '<svg viewBox="0 0 ' + width + " " + height + '" style="max-width:' + width + 'px" role="img" aria-label="' + nodes.length + (nodes.length === 1 ? " component and " : " components and ") + draft.edges.length + (draft.edges.length === 1 ? " connection" : " connections") + '"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="var(--link)"/></marker></defs>' + lines + boxes + "</svg>";
}
function architecture() {
  const names = new Map(draft.nodes.map((n) => [n.id, n.name]));
  return '<h2>Architecture diagram</h2><div class="graph">' + diagram() + "</div>" + (brief.starter_diagram && !draft.nodes.length ? '<button class="btn" id="starter">Add starter diagram</button>' : "") + '<form id="component"><label class="grow">Component name<input name="name" required maxlength="80" placeholder="e.g. API gateway"></label><label>Type<select name="kind">' + kinds.map((k) => "<option>" + k + "</option>").join("") + '</select></label><button class="btn" type="submit">Add component</button><button type="button" class="linkbtn" id="cancel-edit" hidden>Cancel edit</button></form>' + (draft.nodes.length ? "<details><summary>Components (" + draft.nodes.length + ')</summary><ul class="edit-list">' + draft.nodes.map(
    (n) => "<li><span>" + esc(n.name) + " \xB7 " + esc(n.kind) + '</span><span class="actions"><button class="linkbtn" data-edit-node="' + esc(n.id) + '" aria-label="Edit component ' + esc(n.name) + '">Edit</button><button class="linkbtn" data-remove-node="' + esc(n.id) + '" aria-label="Remove component ' + esc(n.name) + '">Remove</button></span></li>'
  ).join("") + "</ul></details>" : "") + (draft.nodes.length > 1 ? "<details open><summary>Connections (" + draft.edges.length + ')</summary><form id="connection"><label>From<select name="from">' + options(draft.nodes) + '</select></label><label>To<select name="to">' + options([...draft.nodes.slice(1), draft.nodes[0]]) + '</select></label><label class="grow">Connection label<input name="label" maxlength="100" placeholder="e.g. forwards request"></label><button class="btn">Connect</button></form><ul class="edit-list">' + draft.edges.map(
    (e) => "<li><span>" + esc(names.get(e.from)) + " \u2192 " + esc(names.get(e.to)) + (e.label ? " \xB7 " + esc(e.label) : "") + '</span><button class="linkbtn" data-remove-edge="' + esc(e.id) + '" aria-label="Remove connection from ' + esc(names.get(e.from)) + " to " + esc(names.get(e.to)) + '">Remove</button></li>'
  ).join("") + "</ul></details>" : "");
}
function prompts() {
  return "<h2>Practice prompts</h2>" + (draft.hints ? list(brief.hints.slice(0, draft.hints)) : '<p class="meta">Reveal a prompt when you need a direction.</p>') + '<button class="btn" id="hint" ' + (draft.hints >= brief.hints.length ? "disabled" : "") + ">Next prompt (" + draft.hints + "/" + brief.hints.length + ")</button>";
}
function saved() {
  const snapshots = history();
  return '<h2>Checkpoints</h2><p class="meta">Save a copy of your diagram, notes, and revealed prompts.</p><form id="checkpoint" class="check-row"><label class="grow">Checkpoint name<input name="label" maxlength="120" placeholder="e.g. First design"></label><button class="btn primary">Save checkpoint</button></form>' + (brief.worked_design?.length && snapshots.some((s) => s.draft.nodes.length || Object.values(s.draft.notes).some((note) => note.trim())) ? "<details><summary>Worked design</summary>" + brief.worked_design.map((p) => "<p>" + esc(p) + "</p>").join("") + "</details>" : brief.worked_design?.length ? "<p>Save a checkpoint with your diagram or notes to see a worked design.</p>" : "") + (snapshots.length ? '<ul class="edit-list">' + snapshots.map(
    (s) => "<li><span><strong>" + esc(s.label) + "</strong><br><small>" + esc(new Date(s.time).toLocaleString()) + '</small></span><button class="btn" data-open="' + esc(s.id) + '" aria-label="Open copy of ' + esc(s.label) + '">Open copy</button></li>'
  ).join("") + "</ul>" : "") + '<details><summary>Start again</summary><p class="meta">Restart with an empty draft. Your current work stays available as a checkpoint.</p><button id="restart" class="btn">Restart question</button></details>';
}
function freeformWorkspace() {
  const p = brief;
  return '<section class="practice"><p class="trail"><a href="#library">System design questions</a> / ' + esc(p.title) + '</p><button class="btn guide-switch" id="guided-view">Guided interview</button><div class="split"><article class="panel brief"><span class="time">' + esc(p.difficulty) + " \xB7 " + p.time_budget_minutes + " minutes</span><h1>" + esc(p.title) + "</h1>" + p.brief_md.split(/\n\s*\n/).map((paragraph) => "<p>" + esc(paragraph) + "</p>").join("") + "<h2>Requirements</h2>" + list(p.requirements) + "<h2>Constraints</h2>" + list(p.constraints) + (p.starter_diagram ? "<details><summary>Follow-up 1</summary><p>" + esc(p.scenarios[0]) + "</p><details><summary>Follow-up 2</summary><p>" + esc(p.scenarios[1]) + "</p></details></details>" : "<h2>Scenarios</h2>" + list(p.scenarios)) + '</article><div class="studio"><section class="panel" id="architecture">' + architecture() + '</section><section class="panel" id="prompts">' + prompts() + '</section><section class="panel"><h2>Design notes</h2><p id="storage-note" class="meta">' + (storageFailed ? "This tab holds your draft. Browser storage is unavailable." : "Your draft saves in this browser as you work.") + "</p>" + p.rubric.map(
    (r) => '<label><span class="criterion">' + esc(r.title) + "</span><span>" + esc(r.prompt) + '</span><textarea aria-label="' + esc(r.title) + ' notes" data-note="' + esc(r.key) + '">' + esc(draft.notes[r.key] || "") + "</textarea></label>"
  ).join("") + '</section><div id="provider-chat"></div><section class="panel" id="history">' + saved() + "</section></div></div></section>";
}
var stageNotes = ["requirements", "data", "api", "request_path", "capacity", "tradeoffs"];
function guideState() {
  return draft.guide ??= { index: 0, checks: {} };
}
function guideAnswer(index) {
  return draft.notes[stageNotes[index]] ?? "";
}
function graphRevision() {
  return JSON.stringify([draft.nodes, draft.edges]);
}
function reviewed(stage2, index) {
  const check = guideState().checks[stage2.key];
  return !!check && check.revision === brief.revision && check.answer === guideAnswer(index) && (index !== 3 || check.graph === graphRevision());
}
function guideFeedback(stage2, index) {
  const check = guideState().checks[stage2.key];
  if (check && check.revision !== brief.revision) return '<p class="meta">The question changed. Review your saved answer against this version.</p>';
  const feedback = check && reviewed(stage2, index) ? designRequirementFeedback(brief, check.answer) : null;
  return !check ? "" : reviewed(stage2, index) ? `<section class="guide-feedback" aria-labelledby="feedback-title">
         <h3 id="feedback-title" tabindex="-1">Self-check</h3>
         <p>${esc(feedback?.observation ?? stage2.check)}</p><p>${esc(feedback?.question ?? stage2.reference)}</p>
         <button class="linkbtn" id="revise-answer">Revise answer</button>
       </section>` : '<p class="meta">Your answer changed. Check this version when you are ready.</p>';
}
function syncGuideFeedback() {
  if (!document.getElementById("stage-feedback")) return;
  const index = guideState().index;
  const stage2 = guidedStages(brief)[index];
  const feedback = guideFeedback(stage2, index);
  const panel = document.getElementById("stage-feedback");
  if (panel.innerHTML !== feedback) panel.innerHTML = feedback;
  const outline = main.querySelector('[aria-current="step"]');
  const current = reviewed(stage2, index);
  const badge = outline.querySelector("small");
  if (current && !badge) outline.insertAdjacentHTML("beforeend", " <small>Checked</small>");
  if (!current) badge?.remove();
}
function predictionControls(stage2) {
  const test = stage2.prediction;
  if (!test) return "";
  const response = guideState().prediction;
  const choice = response?.statement === test.statement && response.revision === brief.revision ? response.choice : void 0;
  const verdict = choice === test.expected ? "That follows from this scenario." : "Reconsider this prediction.";
  return `<fieldset class="guide-prediction"><legend>Test your prediction</legend>
    <p>${esc(test.statement)}</p>
    <div class="actions">
      <button type="button" class="btn" data-prediction="agree" aria-pressed="${choice === true}">Agree</button>
      <button type="button" class="btn" data-prediction="disagree" aria-pressed="${choice === false}">Disagree</button>
    </div>
    ${choice === void 0 ? "" : `<div id="prediction-result" tabindex="-1"><strong>${verdict}</strong><p>${esc(test.explanation)}</p></div>`}
  </fieldset>`;
}
function renderGuide() {
  const stages = guidedStages(brief);
  const state = guideState();
  const index = state.index;
  const stage2 = stages[index];
  const complete = !!state.finished;
  const previous = index > 0 ? `<button class="btn" data-step="${index - 1}">Previous</button>` : "";
  const next = index < stages.length - 1 ? `<button class="btn" data-step="${index + 1}">Next step</button>` : '<button class="btn" id="finish-guide">Finish interview</button>';
  const recap = `<section class="panel guide-card"><h2 id="stage-title" tabindex="-1">Interview summary</h2>
    <ul class="guide-recap">${stages.map((step, i) => `<li><button class="linkbtn" data-step="${i}">${esc(step.title)}</button><p>${esc(guideAnswer(i) || (i === 3 && draft.nodes.length ? "Diagram saved" : "No written answer"))}</p></li>`).join("")}</ul>
    ${index === 5 && brief.worked_design?.length && (draft.nodes.length || Object.values(draft.notes).some((note) => note.trim())) ? "<details><summary>Worked design</summary>" + brief.worked_design.map((p) => "<p>" + esc(p) + "</p>").join("") + "</details>" : ""}
    </section>`;
  const question = `<section class="panel guide-card">
    <p class="meta">Step ${index + 1} of ${stages.length}</p>
    <h2 id="stage-title" tabindex="-1">${esc(stage2.title)}</h2>
    <p class="guide-prompt" id="stage-prompt">${esc(stage2.prompt)}</p>
    ${stage2.context && stage2.context !== brief.brief_md.split(/\n\s*\n/)[0] ? `<p class="guide-context">${esc(stage2.context)}</p>` : ""}
    ${index === 4 ? `<div class="guide-followups">${brief.scenarios.map((scenario, i) => `<details><summary>Follow-up ${i + 1}</summary><p>${esc(scenario)}</p></details>`).join("")}</div>` : ""}
    ${index === 4 && draft.notes.failure_modes ? `<details><summary>Saved failure notes</summary><p>${esc(draft.notes.failure_modes)}</p></details>` : ""}
    ${index === 3 ? `<section id="architecture">${architecture()}</section>` : ""}
    <form id="guide-check" class="guide-answer">
      <label for="stage-answer">Your answer</label>
      <textarea id="stage-answer" aria-describedby="stage-prompt" data-note="${stageNotes[index]}" rows="5">${esc(guideAnswer(index))}</textarea>
      <div class="guide-controls"><button class="btn primary" type="submit">Check answer</button>
        <span class="meta" id="storage-note">${storageFailed ? "Draft held in this tab" : "Saved in this browser"}</span></div>
    </form>
    <div id="stage-feedback">${guideFeedback(stage2, index)}</div>
    ${predictionControls(stage2)}
    <div class="guide-page">${previous}${next}</div>
  </section>`;
  const paragraphs = brief.brief_md.split(/\n\s*\n/);
  return `<section class="practice guide">
    <p class="trail"><a href="#library">System design questions</a> / ${esc(brief.title)}</p>
    <header class="guide-header"><div><span class="time">${esc(brief.difficulty)} \xB7 ${brief.time_budget_minutes} minutes</span>
    <h1>${esc(brief.title)}</h1></div><button id="freeform-view" class="btn">Open studio</button></header>
    <div class="guide-layout"><aside class="panel guide-outline">
    <label class="guide-mobile-step">Interview step<select id="guide-step">
    ${stages.map((step, i) => `<option value="${i}" ${i === index ? "selected" : ""}>${i + 1}. ${esc(step.title)}</option>`).join("")}
    </select></label><nav aria-label="Interview steps">
    ${stages.map((step, i) => `<button data-step="${i}" ${i === index && !complete ? 'aria-current="step"' : ""}><span>${i + 1}.</span> ${esc(step.title)}${reviewed(step, i) ? " <small>Checked</small>" : ""}</button>`).join("")}
    </nav></aside><div class="studio">
    <section class="panel guide-situation">${index === 0 && !complete ? `<p>${esc(paragraphs[0])}</p>` : ""}<details><summary>Question details</summary>
    ${paragraphs.slice(index === 0 && !complete ? 1 : 0).map((p) => `<p>${esc(p)}</p>`).join("")}
    <h3>Requirements</h3>${list(brief.requirements)}<h3>Constraints</h3>${list(brief.constraints)}</details></section>
    ${complete ? recap : question}
    <div id="provider-chat"></div></div></div></section>`;
}
function drawWorkspace(focus) {
  main.innerHTML = draft.workspace === "studio" ? freeformWorkspace() : renderGuide();
  mountProviderChat(document.querySelector("#provider-chat"), () => ({
    title: brief.title,
    description: brief.brief_md,
    draftLabel: "Design notes",
    draftToggle: "Include my design notes",
    draft: [...brief.rubric, { key: "request_path", title: "Request path" }].filter((r) => draft.notes[r.key]).map((r) => r.title + ": " + draft.notes[r.key]).join("\n")
  }));
  if (focus) document.querySelector(focus)?.focus();
}
function route() {
  brief = briefs.find((p) => p.id === location.hash.slice(1));
  if (brief) {
    draft = structuredClone(records.get(keyPrefix + brief.id) || fresh());
    rememberDesign();
    drawWorkspace();
  } else {
    main.innerHTML = library();
  }
  document.title = (brief?.title || "System design") + " \xB7 Interview Workbench";
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
main.addEventListener("input", (event) => {
  if (event.target.id === "design-search") {
    librarySearch = event.target.value;
    const matches = matchingQuestions();
    main.querySelector(".briefs").innerHTML = cards(matches);
    main.querySelector("#design-count").textContent = matchCount(matches);
  }
  if (event.target.dataset.note) {
    draft.notes[event.target.dataset.note] = event.target.value;
    save();
    if (event.target.id === "stage-answer") {
      syncGuideFeedback();
    }
  }
});
function selectGuideStep(index) {
  const state = guideState();
  state.index = index;
  state.finished = false;
  save();
  drawWorkspace("#stage-title");
}
main.addEventListener("change", (event) => {
  if (event.target.id === "guide-step") selectGuideStep(Number(event.target.value));
});
function refresh(id, html, focus) {
  document.getElementById(id).innerHTML = html;
  if (id === "architecture") syncGuideFeedback();
  document.querySelector(focus)?.focus({ preventScroll: true });
}
main.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target, data = new FormData(form);
  if (form.id === "guide-check") {
    const state = guideState();
    const stage2 = guidedStages(brief)[state.index];
    const answer = guideAnswer(state.index);
    if (!answer.trim() && !(state.index === 3 && draft.nodes.length)) {
      announce(state.index === 3 ? "Write an answer or add a component first." : "Write an answer before checking it.");
      document.querySelector("#stage-answer").focus();
      return;
    }
    clearTimeout(timer);
    notice.textContent = "";
    state.checks[stage2.key] = { answer, revision: brief.revision, graph: state.index === 3 ? graphRevision() : null };
    save();
    drawWorkspace("#feedback-title");
    return;
  }
  if (form.id === "component") {
    const name = data.get("name").trim();
    if (!name) {
      announce("Enter a component name.");
      return;
    }
    const existing = draft.nodes.find((n) => n.id === form.dataset.editing);
    if (existing) Object.assign(existing, { name, kind: data.get("kind") });
    else
      draft.nodes.push({
        id: crypto.randomUUID(),
        name,
        kind: data.get("kind")
      });
    save();
    refresh("architecture", architecture(), "#component input");
    announce((existing ? "Updated " : "Added ") + name + ".");
  } else if (form.id === "connection") {
    const from = data.get("from"), to = data.get("to"), label = data.get("label").trim();
    if (from === to) {
      announce("Choose two different components.");
      return;
    }
    if (draft.edges.some(
      (e) => e.from === from && e.to === to && e.label === label
    )) {
      announce("This connection already exists.");
      return;
    }
    draft.edges.push({ id: crypto.randomUUID(), from, to, label });
    save();
    refresh("architecture", architecture(), "#connection select");
    announce("Connection added.");
  } else if (form.id === "checkpoint") {
    checkpoint(
      data.get("label").trim() || "Checkpoint " + (history().length + 1)
    );
    save();
    refresh("history", saved(), "#checkpoint input");
    if (!storageFailed) announce("Checkpoint saved.");
  }
});
main.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.id === "freeform-view" || button.id === "guided-view") {
    draft.workspace = button.id === "freeform-view" ? "studio" : "guided";
    save();
    drawWorkspace(draft.workspace === "studio" ? "#guided-view" : "#stage-title");
    return;
  }
  if (button.hasAttribute("data-step")) {
    selectGuideStep(Number(button.dataset.step));
    return;
  }
  if (button.hasAttribute("data-prediction")) {
    const state = guideState();
    const stage2 = guidedStages(brief)[state.index];
    if (!stage2.prediction) return;
    state.prediction = {
      choice: button.dataset.prediction === "agree",
      statement: stage2.prediction.statement,
      revision: brief.revision
    };
    save();
    drawWorkspace("#prediction-result");
    return;
  }
  if (button.id === "finish-guide") {
    guideState().finished = true;
    checkpoint("Interview summary");
    save();
    drawWorkspace("#stage-title");
    return;
  }
  if (button.id === "revise-answer") {
    document.querySelector("#stage-answer").focus();
    return;
  }
  const { editNode, removeNode, removeEdge, open } = button.dataset;
  if (editNode) {
    const node = draft.nodes.find((n) => n.id === editNode);
    const form = document.querySelector("#component");
    form.dataset.editing = editNode;
    form.elements.namedItem("name").value = node.name;
    form.elements.namedItem("kind").value = node.kind;
    form.querySelector("[type=submit]").textContent = "Save component";
    form.querySelector("#cancel-edit").hidden = false;
    form.elements.namedItem("name").focus();
    return;
  }
  if (button.id === "starter" && brief.starter_diagram && !draft.nodes.length) {
    const starter = brief.starter_diagram;
    const links = [starter, ...starter.connections ?? []];
    const names = [...new Set(links.flatMap((link) => [link.source, link.target]))];
    const ids = new Map(names.map((name) => [name, crypto.randomUUID()]));
    draft.nodes = names.map((name) => ({
      id: ids.get(name),
      name,
      kind: name === starter.target ? "Service" : "External system"
    }));
    draft.edges = links.map((link) => ({
      id: crypto.randomUUID(),
      from: ids.get(link.source),
      to: ids.get(link.target),
      label: link.label
    }));
    save();
    refresh("architecture", architecture(), "#component input");
    announce("Starter diagram added.");
    return;
  }
  if (button.id === "cancel-edit") {
    refresh("architecture", architecture(), "#component input");
    return;
  }
  if (removeNode || removeEdge) {
    if (removeNode)
      draft.nodes = draft.nodes.filter((n) => n.id !== removeNode);
    draft.edges = draft.edges.filter(
      (e) => e.id !== removeEdge && e.from !== removeNode && e.to !== removeNode
    );
    save();
    refresh("architecture", architecture(), "#component input");
    announce(
      removeNode ? "Component and its connections removed." : "Connection removed."
    );
  } else if (button.id === "hint" && draft.hints < brief.hints.length) {
    draft.hints++;
    save();
    refresh("prompts", prompts(), "#hint");
    announce("Prompt " + draft.hints + ". " + brief.hints[draft.hints - 1]);
  } else if (button.id === "restart" || open) {
    const snapshot = open ? history().find((s) => s.id === open) : null;
    preserveCurrent(open ? "Before opening a checkpoint" : "Before restart");
    draft = snapshot ? structuredClone(snapshot.draft) : fresh();
    draft.workspace = "studio";
    save();
    drawWorkspace("#component input");
    announce(
      snapshot ? "Checkpoint opened as a new draft." : "Started a new draft."
    );
  }
});
try {
  const response = await fetch("./briefs.json");
  if (!response.ok) throw new Error();
  briefs = await response.json();
  loadRecords();
  route();
  addEventListener("hashchange", route);
} catch {
  main.innerHTML = '<p class="loading">Could not load the system design questions. Reload the page to try again.</p>';
}
var onlineBase = new URL("../", import.meta.url);
if (document.querySelector("#online-interview:not([hidden])")) {
  void import(new URL("online-entry.mjs", onlineBase).href).then((module) => module.enableOnlineInterview(
    onlineBase,
    () => brief && draft && location.hash === "#" + brief.id ? {
      kind: "design",
      questionId: brief.id,
      questionRevision: brief.revision,
      title: brief.title,
      answerStage: guidedStages(brief)[guideState().index]?.key,
      answer: document.querySelector("#stage-answer")?.value,
      diagram: {
        nodes: draft.nodes.map((n) => n.name),
        connections: draft.edges.map((e) => [draft.nodes.find((n) => n.id === e.from)?.name, e.label, draft.nodes.find((n) => n.id === e.to)?.name].filter(Boolean).join(" \u2192 "))
      }
    } : null
  )).catch(() => {
  });
}
