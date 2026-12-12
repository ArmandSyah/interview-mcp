const element = (id) => document.getElementById(id);
for (const name of ['coding', 'design']) element(`show-${name}`)?.addEventListener('click', () => {
  for (const other of ['coding', 'design']) element(`show-${other}`).setAttribute('aria-pressed', String(other === name));
  element('workspace-image').src = `${name}-workbench.png`;
  element('workspace-image').alt = name === 'coding' ? 'Coding workspace with a problem, Python editor, test results, and coach panel.' : 'System-design workspace with a whiteboard, architecture components, notes, and discussion review.';
  element('workspace-caption').textContent = name === 'coding' ? 'Run Python tests offline and save your draft on this computer.' : 'Draw your system, record decisions, and review saved checkpoints.';
});
