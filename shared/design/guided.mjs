import { designRequirementFeedback } from '../../supabase/functions/_shared/design-requirements.mjs';
export { designRequirementFeedback };

// Compare the same decision in the same words. A pair of numbers alone can
// describe a different event, a new assumption or a clarifying question.
function reversedExample(reference, answer) {
  const sentences = text => text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
  const claims = sentences(answer).filter(s => !s.endsWith('?'))
    .map(s => s.toLowerCase().replace(/[.!]$/, ''));
  for (const example of sentences(reference)) {
    if (example.endsWith('?')) continue;
    const values = example.match(/\b\d+(?:[.,]\d+)*\b/g);
    if (values?.length !== 2 || values[0] === values[1]) continue;
    const original = example.toLowerCase().replace(/[.!]$/, '');
    const swapped = original.replace(/\b\d+(?:[.,]\d+)*\b/g, n => n === values[0] ? values[1] : values[0]);
    if (claims.includes(swapped) && !claims.includes(original)) {
      return {
        observation: example,
        question: 'Your answer puts ' + values[1] + ' and ' + values[0] +
          ' in the opposite order. Which part of the question determines where each belongs?',
      };
    }
  }
  return null;
}

export function designStep(question, stage, answer) {
  return {
    kind: 'design',
    check: stage.check,
    reference: stage.reference,
    feedback: designRequirementFeedback(question, answer) ??
      (stage.key === 'scope' && answer?.trim() ? reversedExample(stage.reference, answer) : null),
  };
}
// Build each stage from the question attached to this session. Installed packs and
// older saved questions can omit fields that the current public catalog supplies.
import checks from './interview-checks.json' with { type: 'json' };
import examples from './stage-examples.json' with { type: 'json' };
import predictions from './predictions.json' with { type: 'json' };
import originalTraces from './original-traces.json' with { type: 'json' };

function stage(key, title, prompt, context, check, reference) {
  return { key, title, prompt, context, check, reference };
}

export function guidedStages(question) {
  const rubric = Object.fromEntries((question.rubric ?? []).map(row => [row.key, row.prompt]));
  const requirements = question.requirements ?? [];
  const limits = question.constraints ?? [];
  const scenarios = question.scenarios ?? [];
  const firstGoal = requirements[0] || question.title;
  // The server supplies these fields with an authorized Pro response.
  const { check: catalogEntry, example, trace: defaultTrace, prediction } = question.guidance ?? {
    check: Object.hasOwn(checks, question.id) ? checks[question.id] : undefined,
    example: examples[question.id],
    trace: originalTraces[question.id],
    prediction: predictions[question.id],
  };
  const reviewed = catalogEntry && question.revision === catalogEntry.revision && scenarios.includes(catalogEntry.scenario) ? catalogEntry : undefined;
  const reference = reviewed ? example : undefined;
  const diagram = question.starter_diagram;
  const trace = diagram ? [diagram.source, diagram.target, diagram.label] :
    reviewed ? defaultTrace : undefined;
  const start = trace ? trace[0] + ' → ' + trace[1] + ': ' + trace[2] : firstGoal;
  const followup = scenarios[1] || scenarios[0] || 'One dependency misses its deadline. What can the caller observe?';
  const stages = [
    stage('scope', 'Scope', rubric.requirements || 'What should a user be able to do?',
      question.brief_md?.split(/\n\s*\n/)[0] || question.title,
      reference?.scope ? 'How does your answer compare with this example?' : 'Does your answer cover these requirements?',
      reference?.scope || requirements.join('\n') || firstGoal),
    stage('data', 'Data', rubric.data || 'Which records do you need?',
      firstGoal, 'Who can change each record? What must stay true when two updates compete?',
      reference?.data || rubric.data || firstGoal),
    stage('interfaces', 'Interfaces', rubric.api || 'What request does the caller send?',
      requirements[1] || firstGoal, 'What can the caller rely on after success?',
      reference?.interfaces || rubric.api || requirements[1] || firstGoal),
    stage('path', 'Request path', 'Trace this operation from start to finish. Use the board or describe the steps in order.',
      start, 'Where does the system make the decision, and what does the caller observe?',
      'Start with this operation: ' + start + '. ' + (reference?.interfaces || firstGoal)),
    stage('capacity', 'Capacity and failures', rubric.capacity || 'Estimate the load that changes your design. State your assumptions and units.',
      limits.join('\n') || firstGoal, scenarios[0] || followup,
      [rubric.failure_modes, limits[0]].filter(Boolean).join('\n') || followup),
    stage('review', 'Review', reviewed?.decision || followup,
      rubric.tradeoffs || 'Choose one design decision and explain what would make you change it.',
      rubric.failure_modes || 'What can a user observe if the operation fails?',
      reviewed?.consequence || ('Test your proposed guarantee against this case: ' + followup)),
  ];
  if (reviewed && prediction) stages.at(-1).prediction = prediction;
  return stages;
}
