import { designRequirementFeedback } from '../../supabase/functions/_shared/design-requirements.mjs';
export { designRequirementFeedback };

export function designStep(question, stage, answer) {
  return {
    kind: 'design',
    check: stage.check,
    reference: stage.reference,
    feedback: designRequirementFeedback(question, answer),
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
    stage('scope', 'Scope', 'Who uses this system, what must they accomplish, and what would you leave out?',
      question.brief_md?.split(/\n\s*\n/)[0] || question.title,
      rubric.requirements || 'Which outcome does your design promise?',
      requirements.join('\n') || firstGoal),
    stage('data', 'Data', 'Which records do you need? Describe who may change them and what must stay true.',
      firstGoal, rubric.data || 'Which record decides the outcome when two updates compete?',
      reference?.data || rubric.data || firstGoal),
    stage('interfaces', 'Interfaces', 'Give one concrete request, command, or event. What does the caller learn from the response?',
      requirements[1] || firstGoal, rubric.api || 'What can the caller rely on after success?',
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
