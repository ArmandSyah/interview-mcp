// Compare quantities only when the question and answer name the same measure.
// A difference prompts a clarification. A design can legitimately use a different
// per-worker budget, regional allocation, or test load.
const words = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];
const number = String.raw`(?:\d[\d,]*(?:\.\d+)?|${
  words.join('|')
})(?:\s+(?:thousand|million|billion))?`;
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
  'times',
  'requests',
]);

function numeric(text) {
  const [raw, scale] = text.toLowerCase().replaceAll(',', '').split(/\s+/);
  return (words.includes(raw) ? words.indexOf(raw) : Number(raw)) * (scales[scale] ?? 1);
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

const split = (text) => (text || '').split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
const ignore = new Set(
  'the and for that this with when each from must should service system design which your will support allow scope requirement expect would'
    .split(' '),
);
function terms(s) {
  return new Set(
    (s.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !ignore.has(w)).map((w) =>
      w.replace(/(?:ing|ed|s)$/, '')
    ),
  );
}

function satisfiesBound(fact, value) {
  const index = fact.statement.toLowerCase().indexOf(fact.phrase.toLowerCase());
  if (index < 0) return false;
  const prefix = fact.statement.slice(0, index).trimEnd();
  if (/\b(?:up to|at most|no more than|within)$/i.test(prefix)) return value <= fact.value;
  if (/\b(?:less|fewer) than$/i.test(prefix)) return value < fact.value;
  if (/\b(?:at least|no fewer than)$/i.test(prefix)) return value >= fact.value;
  return false;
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
  for (const original of split(answer)) {
    const sentence = original.replace(/^(?:instead of|rather than) [^,]+,\s*/i, '')
      .split(/\s+(?:instead of|rather than)\s+|,\s*not\s+/i)[0];
    // Distinguish examples, rejected alternatives, and known failures from proposed requirements.
    if (
      /\b(?:for example|e\.g\.|instead of|rather than|not|never|if|suppose|testing|load test)\b/i
        .test(sentence)
    ) continue;
    const localScope = sentence.match(
      /\b(?:per|on each|for each) (?:shard|worker|server|replica|node|partition|region)\b/i,
    );
    for (const offer of measures(sentence)) {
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
    for (const sentence of split(answer)) {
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
  // When the candidate explicitly defers a feature, refer to the closest stated
  // requirement. Do not infer a contradiction from an ordinary architecture choice.
  for (const sentence of split(answer)) {
    if (
      !/\b(?:out of scope|outside (?:our |the )?scope|will not support|won't support|leave out|defer|ignore|omit)\b/i
        .test(sentence)
    ) continue;
    const candidate = terms(sentence);
    const ranked = (question.requirements || []).map((requirement) => ({
      requirement,
      shared: [...terms(requirement)].filter((term) => candidate.has(term)).length,
    })).sort((a, b) => b.shared - a.shared);
    if (ranked[0]?.shared >= 2 && ranked[0].shared > (ranked[1]?.shared ?? 0)) {
      return {
        observation: ranked[0].requirement,
        question:
          'Which part would you still support, and which part would you ask the interviewer to change?',
      };
    }
  }
  return null;
}
