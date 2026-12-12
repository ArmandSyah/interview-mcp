// Compare quantities only when the question and answer name the same measure.
// A difference prompts a clarification. A design can legitimately use a different
// per-worker budget, regional allocation, or test load.
const units =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'
    .split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const cardinals = Object.fromEntries([
  ...units.map((word, index) => [word, index]),
  ...tens.map((word, index) => [word, (index + 2) * 10]),
]);
const written = `(?:(?:${tens.join('|')})(?:[- ](?:${units.slice(1, 10).join('|')}))?|${
  units.join('|')
})`;
const number = String
  .raw`(?:\d+(?:,\d{3})*(?:\.\d+)?|${written})(?:\s+(?:thousand|million|billion))?`;
const perTime = String
  .raw`(?:\/\s*|\s+(?:per|a|each|every)\s+)(seconds?|secs?|s|minutes?|mins?|min|hours?|hrs?|h|days?|d)\b`;
const rates = new RegExp(
  String
    .raw`\b(${number})\s+(?:API\s+)?((?:(?!(?:per|for|a|each|every)\b)[a-z]+\s+){0,2}[a-z]+)(?:\s+(?:per|for each|for every)\s+(?:account|customer|user|tenant))?${perTime}`,
  'gi',
);
const shortRates = new RegExp(
  String.raw`\b(${number})\s*(rps|rpm|qps|reqs?\s*\/\s*(?:s|sec|min))\b`,
  'gi',
);
const counts = new RegExp(
  String
    .raw`\b(${number})\s+(?:(?:API|active|new|concurrent|enrolled|supported|cached|edge|daily)\s+)?([a-z]+s)\b`,
  'gi',
);
const sizes = new RegExp(String.raw`\b(${number})\s*(KB|MB|GB|TB)\b`, 'gi');
const seconds = {
  s: 1,
  sec: 1,
  second: 1,
  min: 60,
  minute: 60,
  h: 3600,
  hr: 3600,
  hour: 3600,
  d: 86400,
  day: 86400,
};
const scales = { thousand: 1e3, million: 1e6, billion: 1e9 };
const stopNouns = new Set([
  'seconds',
  'minutes',
  'hours',
  'days',
  'milliseconds',
  'weeks',
  'times',
  'requests',
]);

function numeric(text) {
  const parts = text.toLowerCase().replaceAll(',', '').split(/[-\s]+/);
  const scale = Object.hasOwn(scales, parts.at(-1)) ? scales[parts.pop()] : 1;
  return parts.reduce((sum, part) => sum + (cardinals[part] ?? Number(part)), 0) * scale;
}

function measures(sentence) {
  const result = [];
  for (const [phrase, value, subject, unit] of sentence.matchAll(rates)) {
    result.push({
      key: 'rate ' + subject.toLowerCase().replace(/s$/, ''),
      phrase,
      value: numeric(value) / seconds[unit.toLowerCase().replace(/s$/, '') || 's'],
    });
  }
  for (const [phrase, value, unit] of sentence.matchAll(shortRates)) {
    result.push({
      key: unit.toLowerCase() === 'qps' ? 'rate query' : 'rate request',
      phrase,
      value: numeric(value) / (/rpm|min/i.test(unit) ? 60 : 1),
    });
  }
  // A bare rate such as "60/min" has no subject. Use it only for an explicit quota.
  if (/\b(quota|limit|allow|cap)\b/i.test(sentence)) {
    const bare = new RegExp(String.raw`\b(${number})\s*\/\s*(s|sec|min|h)\b`, 'gi');
    for (const [phrase, value, unit] of sentence.matchAll(bare)) {
      result.push({
        key: 'rate request',
        phrase,
        value: numeric(value) / seconds[unit.toLowerCase()],
      });
    }
  }
  for (const match of sentence.matchAll(counts)) {
    const [phrase, value, noun] = match;
    if (
      stopNouns.has(noun.toLowerCase()) || result.some((item) => item.phrase.startsWith(phrase))
    ) continue;
    const following = sentence.slice(match.index + phrase.length).match(/^\s+and\s+(.+)/i);
    const nextRate = following && [...following[1].matchAll(rates)][0];
    if (nextRate?.index === 0) {
      const unit = nextRate[3].toLowerCase().replace(/s$/, '') || 's';
      result.push({
        key: 'rate ' + noun.toLowerCase().replace(/s$/, ''),
        phrase: phrase + ' per ' + unit,
        value: numeric(value) / seconds[unit],
      });
    } else {
      result.push({ key: 'count ' + noun.toLowerCase(), phrase, value: numeric(value) });
    }
  }
  for (const match of sentence.matchAll(sizes)) {
    const [phrase, value, unit] = match;
    const prefix = sentence.slice(0, match.index).split(/[,;]|\band\b/i).at(-1);
    const role = /\b(maximum|max|largest|up to|size limit)\b/i.test(prefix)
      ? 'maximum'
      : /\b(average|mean)\b/i.test(prefix)
      ? 'average'
      : undefined;
    if (role) {
      result.push({
        key: role + ' size',
        phrase,
        value: numeric(value) * 1e3 ** ['kb', 'mb', 'gb', 'tb'].indexOf(unit.toLowerCase()),
      });
    }
  }
  return result;
}

const split = (text) => (text || '').split(/(?<!e\.g\.)(?<=[.!?])\s+|\n+/i).filter(Boolean);
const ignore = new Set(
  'the and for that this with when each from must should service system design which your will support allow scope requirement expect would'
    .split(' '),
);
function terms(s) {
  return new Set(
    (s.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !ignore.has(w)).map((w) =>
      w.replace(/(?<=ch|sh|ss|x)es$|(?:ing|ed|s)$/, '')
    ),
  );
}

// Use the same upper/lower bound handling for parsed measures and exact restatements.
function fitsBound(prefix, expected, proposed) {
  if (/(?:\b(?:up to|at most|no more than|within|maximum of)|<=|≤)$/i.test(prefix)) {
    return proposed <= expected;
  }
  if (/(?:\b(?:under|below|less than|fewer than)|<)$/i.test(prefix)) return proposed < expected;
  if (/(?:\b(?:at least|no fewer than|minimum of)|>=|≥)$/i.test(prefix)) {
    return proposed >= expected;
  }
  if (/(?:\b(?:over|more than|greater than)|>)$/i.test(prefix)) return proposed > expected;
  return false;
}

function satisfiesBound(fact, value) {
  const index = fact.statement.toLowerCase().indexOf(fact.phrase.toLowerCase());
  if (index < 0) return false;
  const prefix = fact.statement.slice(0, index).trimEnd();
  return fitsBound(prefix, fact.value, value);
}

// Only compare durations when the surrounding words identify the same decision.
// Months and years do not have a fixed duration.
const durationSeconds = { ...seconds, week: 604_800, ms: 0.001, millisecond: 0.001 };
const quantities = new RegExp(
  String
    .raw`\b(${number})(?:(?:[ -]|(?<=\d))(milliseconds?|ms|seconds?|secs?|s|minutes?|mins?|hours?|hrs?|h|days?|d|weeks?))?\b`,
  'gi',
);
function numberedSentence(sentence) {
  const numbers = [];
  const wording = sentence.replace(quantities, (phrase, value, unit, index) => {
    const key = unit?.toLowerCase();
    const factor = unit ? durationSeconds[key] ?? durationSeconds[key.slice(0, -1)] : 1;
    const amount = numeric(value) * factor;
    numbers.push({ phrase, index, amount });
    return unit ? '# duration' : '#';
  }).toLowerCase()
    .replace(/^(?:i|we) (?:would |will |plan to |assume (?:that )?|propose (?:that )?)?/, '')
    .replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim();
  return { sentence, wording, numbers };
}

function deadlineWording(wording) {
  return wording.replace(/\b(?:should|must|would)\b/, 'will')
    .replace(/\b(?:in )?(?:no more than|at most) # duration\b/g, 'within # duration');
}

function changedRestatement(sentence, statements) {
  const offered = numberedSentence(sentence);
  if (!offered.numbers.length || sentence.endsWith('?')) return null;
  // A candidate can restate an instruction as a promise by the service. Match
  // the whole action, including the event that starts the clock and any qualifiers.
  const deadline = deadlineWording(offered.wording);
  const hasDeadline = /\b(?:within|under|below|less than) # duration\b/.test(deadline);
  const action = deadline.replace(
    /^(?:the|our|this) (?:site|website|app|application|service|system|platform) will /,
    '',
  );
  const matches = statements.filter((fact) => {
    if (fact.wording === offered.wording) return true;
    if (!hasDeadline) return false;
    const required = deadlineWording(fact.wording);
    return required === deadline || required === action;
  });
  // An older revision or another example may use the same words for two values.
  if (matches.length !== 1) return null;
  const fact = matches[0];
  // A candidate can type a literal # in place of an unknown value.
  if (fact.numbers.length !== offered.numbers.length) return null;
  const changes = fact.numbers.flatMap(({ amount }, index) => {
    // Converting milliseconds to seconds can round the final digit.
    const other = offered.numbers[index].amount;
    return Math.abs(amount - other) > Number.EPSILON * Math.max(amount, other) ? [index] : [];
  });
  if (changes.length !== 1) return null;
  const index = changes[0], original = fact.numbers[index], proposed = offered.numbers[index];
  if (
    fitsBound(
      fact.sentence.slice(0, original.index).trimEnd(),
      original.amount,
      proposed.amount,
    )
  ) return null;
  return {
    observation: fact.sentence,
    question: 'You used ' + proposed.phrase + ' where the question specifies ' + original.phrase +
      '. How would your design meet the stated requirement?',
  };
}

const capacityClaim =
  /\b(?:capacity|total|limit|maximum|minimum|typical|average|at most|at least|allow|expect|support|use|keep|allocate|handle|assume|plan for|provision|we have|there are)\b/i;
const aggregateScope = new RegExp(String.raw`\bacross (?:all|${number}) ([a-z]+)s\b`, 'i');

function describesSubset(requirement, sentence) {
  const collection = requirement.match(aggregateScope)?.[1];
  if (!collection || /\b(?:total|combined|across all)\b/i.test(sentence)) return false;
  const parts = sentence.toLowerCase().matchAll(
    /\b(?:one|each|largest|busiest|per) ([a-z]+)(?: ([a-z]+))?\b/g,
  );
  for (const [, first, second] of parts) {
    if (first === collection.toLowerCase() || second === collection.toLowerCase()) return true;
  }
  return false;
}

function omittedFeature(sentence) {
  if (sentence.endsWith('?') || /\bdefer\b.+\buntil\b/i.test(sentence)) return;
  const claim = sentence.replace(/[.!]+$/, '')
    .replace(/ (?:from (?:this|our|the) design|for now|in the first release)$/i, '');
  const direct = claim.match(
    /^(?:(?:i|we)(?:['’]ll| (?:will|would|plan to|intend to))? )?(?:omit|ignore|leave out|defer|(?:will not|won['’]t) support)\s+(.+)$/i,
  );
  if (direct) return direct[1];
  return claim.match(/^(.+?) (?:is|are) (?:out of scope|outside (?:our |the )?scope)$/i)?.[1];
}

function featureWords(text) {
  return ' ' + text.toLowerCase().replace(/['’]s\b/g, '').replace(/([a-z]{3,})s\b/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ').trim() +
    ' ';
}

export function designRequirementFeedback(question, answer) {
  if (!question || !answer?.trim()) return null;
  const statements = [
    ...split((question.brief_md || '').split(/\n\s*\n/)[0]),
    ...(question.requirements || []).flatMap(split),
    ...(question.constraints || []).flatMap(split),
  ];
  const expected = statements.flatMap((statement) =>
    measures(statement).map((item) => ({ ...item, statement }))
  );
  const numbered = [...new Set(statements)].map(numberedSentence);
  // A request for clarification does not assert a change to the requirements.
  const claims = split(answer).filter((s) =>
    !/^(?:how|what|which|why|when|where|who)\b.*\?$/i.test(s.trim())
  );
  for (const original of claims) {
    const sentence = original.replace(/^(?:instead of|rather than) [^,]+,\s*/i, '')
      .split(/\s+(?:instead of|rather than)\s+|,\s*not\s+/i)[0];
    if (/\b(?:for example|suppose|testing|load test)\b|\be\.g\./i.test(sentence)) continue;
    const restatement = changedRestatement(sentence, numbered);
    if (restatement) return restatement;
    // A negated phrase or a hypothetical quantity alone does not establish a new requirement.
    if (/\b(?:instead of|rather than|not|never|if)\b/i.test(sentence)) continue;
    const localScope = sentence.match(
      /\b(?:per|on each|for each) (?:shard|worker|server|replica|node|partition|region)\b/i,
    );
    for (const offer of measures(sentence)) {
      // Two parties accepting the same table is a race within a much larger waitlist.
      // Require a capacity claim for counts unless the answer restates the original sentence.
      if (
        offer.key.startsWith('count ') &&
        !capacityClaim.test(
          sentence.slice(0, sentence.indexOf(offer.phrase) + offer.phrase.length),
        ) &&
        sentence.replace(/[.!?]$/, '') !== offer.phrase
      ) continue;
      const matches = expected.filter((item) => item.key === offer.key);
      if (localScope) {
        const shared = matches.find((fact) =>
          fact.key.startsWith('rate ') &&
          /\b(?:across all|collectively|in total|combined)\b/i.test(fact.statement)
        );
        if (
          shared && offer.value >= shared.value &&
          !/\b(?:share[ds]?|globally|aggregate|combined|across all)\b/i.test(sentence)
        ) {
          return {
            observation: shared.statement,
            question: 'You used ' + offer.phrase + ' ' + localScope[0] +
              '. How will you enforce the shared limit across the whole service?',
          };
        }
        continue;
      }
      if (
        !matches.length ||
        matches.some((item) =>
          Math.abs(item.value - offer.value) < 1e-9 || satisfiesBound(item, offer.value)
        )
      ) continue;
      // Several different values for the same measure need more context.
      if (!matches.every((item) => item.value === matches[0].value)) continue;
      const fact = matches[0];
      if (offer.key.startsWith('rate ') && describesSubset(fact.statement, sentence)) continue;
      // A rate for each device does not describe the combined traffic.
      if (
        offer.key.startsWith('rate ') && /\beach\b/i.test(fact.statement) &&
        /\b(?:combined|across all|in total)\b/i.test(sentence)
      ) continue;
      return {
        observation: fact.statement,
        question: 'You used ' + offer.phrase + '. How would your design work with ' +
          fact.phrase + '?',
      };
    }
  }
  // If the question expressly excludes a feature, discuss a proposal to add it.
  for (const statement of statements) {
    const excluded = statement.match(/^(.+?) (?:is|are) (?:outside|out of) (?:the )?scope\b/i);
    if (!excluded) continue;
    const features = terms(excluded[1]);
    for (const sentence of claims) {
      if (/\b(?:not|no|avoid|exclude|defer|outside|out of|without)\b/i.test(sentence)) continue;
      if (!/\b(?:add|use|rank|include|show|build|support|implement)\b/i.test(sentence)) continue;
      if ([...terms(sentence)].some((term) => features.has(term))) {
        return {
          observation: statement,
          question:
            'Would this feature change the scope? How would you meet the original requirement?',
        };
      }
    }
  }
  // A direct omission can affect several requirements. Shared words alone do not
  // establish that they describe the same feature.
  for (const sentence of claims) {
    const target = omittedFeature(sentence.trim());
    if (!target) continue;
    const candidate = [...terms(target)].filter((word) =>
      !['same', 'much', 'every', 'their'].includes(word)
    );
    if (candidate.length < 2) continue;
    const matches = (question.requirements || []).filter((requirement) => {
      const words = terms(requirement);
      return candidate.every((word) => words.has(word));
    });
    if (!matches.length) continue;
    const feature = target.replace(/^[A-Z](?=[a-z])/, (initial) => initial.toLowerCase());
    const phrase = featureWords(feature.replace(/^(?:the|an?)\s+/i, ''));
    const affected = matches.length === 1
      ? matches
      : matches.filter((line) => featureWords(line).includes(phrase));
    if (affected.length) {
      return {
        observation: affected.join(' '),
        question: feature.length <= 120 && !feature.includes(':')
          ? 'How would you meet ' +
            (affected.length === 1 ? 'this requirement' : 'these requirements') +
            ' without ' + feature + '?'
          : 'What would change for users if you left this out?',
      };
    }
  }
  return null;
}
