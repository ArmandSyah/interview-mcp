import { ProviderChat } from './ProviderChat';
import { WordingReport } from './WordingReport';
import './canvas-setup';
import { useCanvasTheme } from './appearance';
import { questionAccess } from './question-access';
import { matchesQuestionSearch } from './question-search';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Excalidraw,
  MainMenu,
  convertToExcalidrawElements,
  exportToBlob,
  CaptureUpdateAction,
} from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type {
  ExcalidrawImperativeAPI,
  AppState,
  BinaryFiles,
  ExcalidrawInitialDataState,
  LibraryItems,
} from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { Settings2, Sparkles, Send, Square, X } from 'lucide-react';
import { Markdown } from './Markdown';
import { GuidedDesign } from './GuidedDesign';
import { SettingsDialog } from './Settings';
import type { DraftWriter } from './draft-writer';
import { useActions } from './actions';
import { Modal } from './Modal';
import { useChatStop } from './chat-stop';
import { canvasElements } from './canvas-elements';
import { ChatMessage } from './App';
import {
  MAX_DIAGRAM_LABEL_CHARACTERS,
  designEvidenceChanged,
  guidedNoteKeys,
  noteSections,
  type GuidedKey,
  type DesignCheckpoint,
  type DesignDraft,
  type DesignLibrary,
  type DesignScene,
} from '../shared/design';
import { OnlineInterview } from './OnlineInterview';
import type { Snapshot } from '../shared/types';

function onlineDiagram(elements: DesignScene['elements']) {
  const active = elements.filter((e) => !e.isDeleted);
  const labels = new Map(
    active
      .filter((e) => e.type === 'text')
      .map((e) => [e.containerId || e.id, String(e.text || '')]),
  );
  const connections = active
    .filter((e) => e.type === 'arrow')
    .map((e) => {
      const start = (e.startBinding as { elementId?: string } | undefined)?.elementId;
      const end = (e.endBinding as { elementId?: string } | undefined)?.elementId;
      return [labels.get(start), labels.get(e.id), labels.get(end)].filter(Boolean).join(' → ');
    })
    .filter(Boolean);
  return {
    nodes: [
      ...new Set(
        active
          .filter((e) => e.type !== 'arrow' && !e.containerId)
          .map((e) => labels.get(e.id))
          .filter((v): v is string => !!v),
      ),
    ],
    connections,
  };
}

const palette = [
  'Client',
  'Service',
  'Database',
  'Cache',
  'Queue',
  'Worker',
  'Object storage',
] as const;
type Props = {
  openBankQuestion?: (kind: 'coding' | 'design', id: string) => void;
  snapshot: Snapshot;
  drafts: DraftWriter<DesignDraft>;
  saveDraft: (id: string, draft: DesignDraft) => void;
  libraryDrafts: DraftWriter<DesignLibrary>;
  saveLibrary: (workspaceId: string, library: DesignLibrary) => void;
  flushWorkspace: () => Promise<void>;
  saved: string;
  message: string;
  setMessage: (value: string | ((previous: string) => string)) => void;
  switchMode: () => void;
  openQueue: () => void;
  connectionControl: ReactNode;
  clearError: () => void;
};
function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : 'Operation failed').replace(
    /^Error invoking remote method '[^']+': Error: /,
    '',
  );
}
function sceneData(
  elements: readonly ExcalidrawElement[],
  state: AppState,
  files: BinaryFiles,
  previous: DesignScene,
): DesignScene {
  return {
    elements: canvasElements(elements as unknown as DesignScene['elements'], previous.elements),
    appState: {
      viewBackgroundColor: state.viewBackgroundColor,
      scrollX: state.scrollX,
      scrollY: state.scrollY,
      zoom: { value: state.zoom.value },
    },
    files: structuredClone(files) as unknown as DesignScene['files'],
  };
}

export function DesignWorkbench({
  snapshot,
  openBankQuestion,
  drafts,
  saveDraft,
  libraryDrafts,
  saveLibrary,
  flushWorkspace,
  saved,
  message,
  setMessage,
  switchMode,
  openQueue,
  connectionControl,
  clearError,
}: Props) {
  const offline = snapshot.settings.offlineMode;
  const canvasTheme = useCanvasTheme();
  const actions = useActions();
  const { draftsFrozen } = actions;
  const busy = actions.busy || snapshot.busy;
  const session = snapshot.designSessions.find(
    (item) => item.id === snapshot.activeDesignSessionId,
  );
  const [draft, setDraft] = useState<DesignDraft | null>(null);
  const [fullWorkspace, setFullWorkspace] = useState(
    () => localStorage.getItem('design-workspace-view') === 'full',
  );
  const [readOnlyStage, setReadOnlyStage] = useState<GuidedKey>();
  const [questionSearch, setQuestionSearch] = useState('');
  const visibleQuestions = snapshot.designProblems
    .filter((question) => matchesQuestionSearch(question, questionSearch))
    .map((problem) => ({ problem, access: questionAccess(snapshot, problem) }));
  const [library, setLibrary] = useState<DesignLibrary>([]);
  const latestLibrary = useRef<DesignLibrary | null>(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const loadPending = useRef(false);
  const chatStop = useChatStop(snapshot.chatId, (message) => {
    clearError();
    setError(message);
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tab, setTab] = useState<'notes' | 'review' | 'coach'>('notes');
  const [history, setHistory] = useState<DesignCheckpoint[] | null>(null);
  const historyButton = useRef<HTMLButtonElement>(null);
  const [running, setRunning] = useState(false);
  const [dirty, setDirty] = useState(false);
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const latest = useRef<DesignDraft | null>(null);
  const activeId = useRef<string | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const flush = useCallback(async () => {
    try {
      await flushWorkspace();
      if (!drafts.dirty) setDirty(false);
    } catch (error) {
      setError(errorText(error));
      throw error;
    }
  }, [drafts, flushWorkspace]);
  useEffect(() => {
    if (saved === 'Saved locally') setDirty(false);
  }, [saved]);
  useEffect(() => {
    let live = true;
    activeId.current = session?.id ?? null;
    latest.current = null;
    latestLibrary.current = null;
    api.current = null;
    setDraft(null);
    setReadOnlyStage(undefined);
    setRunning(false);
    setHistory(null);
    setDirty(false);
    setLoadError('');
    loadPending.current = !!session;
    if (session)
      void Promise.all([
        window.interview.loadDesignDraft(session.id),
        window.interview.loadDesignLibrary(snapshot.workspaceId),
      ])
        .then(([value, savedLibrary]) => {
          if (!live) return;
          const current = drafts.get(session.id) ?? value;
          const currentLibrary = libraryDrafts.get(snapshot.workspaceId) ?? savedLibrary;
          latestLibrary.current = currentLibrary;
          setLibrary(currentLibrary);
          latest.current = current;
          setDraft(current);
          setDirty(designEvidenceChanged(value, current));
        })
        .catch((error) => {
          if (live) setLoadError(errorText(error));
        })
        .finally(() => {
          if (live) loadPending.current = false;
        });
    return () => {
      live = false;
      latestLibrary.current = null;
    };
  }, [
    session?.id,
    drafts,
    libraryDrafts,
    loadAttempt,
    snapshot.designStatusRevision,
    snapshot.workspaceId,
  ]);
  function retryLoad() {
    if (!session || loadPending.current || busy) return;
    loadPending.current = true;
    setError('');
    clearError();
    setLoadAttempt((attempt) => attempt + 1);
  }
  const change = useCallback(
    (value: DesignDraft) => {
      if (draftsFrozen()) return;
      const id = activeId.current;
      if (!id) return;
      if (latest.current && designEvidenceChanged(latest.current, value)) setDirty(true);
      latest.current = value;
      setDraft(value);
      saveDraft(id, value);
    },
    [saveDraft, draftsFrozen],
  );
  useEffect(() => {
    if (!running || actions.closing) return;
    const tick = setInterval(() => {
      if (latest.current)
        change({ ...latest.current, elapsedSeconds: latest.current.elapsedSeconds + 1 });
    }, 1000);
    return () => clearInterval(tick);
  }, [running, change, actions.closing]);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.chat.at(-1)?.text]);

  async function action(operation: () => Promise<unknown>) {
    if (snapshot.busy) return;
    try {
      await actions.run(async () => {
        setError('');
        clearError();
        await flush();
        await operation();
      });
    } catch (error) {
      setError(errorText(error));
    }
  }
  function addComponent(kind: (typeof palette)[number]) {
    if (!api.current || !draft) return;
    const state = api.current.getAppState();
    const count = api.current
      .getSceneElements()
      .filter((element) => element.type !== 'text').length;
    const columns = Math.max(1, Math.floor(state.width / state.zoom.value / 200));
    const x = -state.scrollX + 70 + (count % columns) * 190;
    const y = -state.scrollY + 100 + Math.floor(count / columns) * 110;
    const elements = convertToExcalidrawElements([
      {
        type: kind === 'Database' || kind === 'Cache' ? 'ellipse' : 'rectangle',
        x,
        y,
        width: 160,
        height: 70,
        backgroundColor: '#dbeafe',
        strokeColor: '#155796',
        customData: { componentKind: kind.toLowerCase().replaceAll(' ', '_') },
        label: { text: kind, fontSize: 18, fontFamily: 2 },
      },
    ]);
    api.current.updateScene({
      elements: [...api.current.getSceneElements(), ...elements],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }
  function insertStarter() {
    const canvas = api.current;
    const diagram = session?.brief.starter_diagram;
    if (!canvas || !diagram || canvas.getSceneElements().length || locked) return;
    const links = [diagram, ...(diagram.connections ?? [])];
    const labels = [...new Set(links.flatMap((link) => [link.source, link.target]))];
    const state = canvas.getAppState();
    const nodes = labels.map((text, index) => ({
      type: 'rectangle' as const,
      id: crypto.randomUUID(),
      x: -state.scrollX + 20 + (index % 2) * 340,
      y: -state.scrollY + 40 + Math.floor(index / 2) * 210,
      width: 160,
      height: 74,
      label: { text },
    }));
    const byLabel = new Map(nodes.map((node) => [node.label.text, node]));
    const arrows = links.map((link) => {
      const start = byLabel.get(link.source)!;
      const end = byLabel.get(link.target)!;
      return {
        type: 'arrow' as const,
        x: start.x + 80,
        y: start.y + 37,
        start: { id: start.id },
        end: { id: end.id },
        label: { text: link.label },
      };
    });
    const elements = convertToExcalidrawElements([...nodes, ...arrows]);
    canvas.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    canvas.scrollToContent(elements, { fitToContent: true });
  }
  async function exportDesign(format: 'excalidraw' | 'workspace' | 'png') {
    if (format !== 'png') {
      await window.interview.exportDesign(format);
      return;
    }
    if (!api.current) throw new Error('Canvas is not ready');
    const blob = await exportToBlob({
      elements: api.current.getSceneElements(),
      appState: { ...api.current.getAppState(), exportBackground: true },
      files: api.current.getFiles(),
      mimeType: 'image/png',
    });
    await window.interview.exportDesign('png', new Uint8Array(await blob.arrayBuffer()));
  }
  const stale = !!session?.review && (dirty || session.review.scene_digest !== session.draftDigest);
  const finished = session?.status === 'completed';
  const locked = finished || !snapshot.designSessionVerified;
  const ready = !!session && !!draft;
  const guidedView = ready && draft.practiceMode === 'guided' && !fullWorkspace;
  const showCanvas =
    !guidedView || ((locked ? readOnlyStage : undefined) ?? draft.guided?.stage) === 'path';
  const shortenedLabels = draft?.scene.elements.some(
    (element) =>
      !element.isDeleted &&
      typeof element.text === 'string' &&
      element.text.length > MAX_DIAGRAM_LABEL_CHARACTERS,
  );
  const remaining = Math.max(
    0,
    (session?.brief.time_budget_minutes ?? 40) * 60 - (draft?.elapsedSeconds ?? 0),
  );
  const duration = `${Math.floor(remaining / 60)
    .toString()
    .padStart(2, '0')}:${(remaining % 60).toString().padStart(2, '0')}`;

  return (
    <div className="app-shell design-shell">
      <header className="topbar">
        <div className="brand">
          INTERVIEW<span className="brand-light"> WORKBENCH</span>
          <span className="local-badge">LOCAL FIRST</span>
        </div>
        <div className="mode-switch">
          <button className="secondary small" disabled={busy} onClick={openQueue}>
            Practice queue
          </button>
          <button className="secondary small" disabled={busy} onClick={switchMode}>
            Coding
          </button>
          <button className="primary small" aria-pressed="true">
            System design
          </button>
          <OnlineInterview
            openQuestion={openBankQuestion}
            offline={offline}
            context={() =>
              session
                ? {
                    kind: 'design',
                    questionId: session.problem_id,
                    title: session.brief.title,
                    questionRevision: session.brief.revision,
                    answerStage: draft?.guided?.stage ?? 'scope',
                    answer:
                      document.querySelector<HTMLTextAreaElement>('.guided-design textarea')?.value,
                    diagram: draft ? onlineDiagram(draft.scene.elements) : undefined,
                  }
                : null
            }
          />
          {connectionControl}
        </div>
        <button
          className="icon-button"
          aria-label="Open settings"
          disabled={busy}
          onClick={() => setSettingsOpen(true)}
        >
          <Settings2 size={18} />
        </button>
      </header>
      <div
        className={`design-layout${guidedView ? ' design-guided-layout' : ''}${guidedView && tab === 'notes' ? ' guided-focus' : ''}`}
        inert={draftsFrozen()}
      >
        <aside className="design-brief">
          <details open={!guidedView} key={guidedView ? 'guided-library' : 'full-library'}>
            <summary hidden={!guidedView}>Browse questions</summary>
            <div className="section-heading">
              SYSTEM DESIGN QUESTIONS{' '}
              <span className="count" role="status">
                {questionSearch.trim()
                  ? `${visibleQuestions.length} of ${snapshot.designProblems.length}`
                  : snapshot.designProblems.length}
              </span>
            </div>
            <label className="search-field">
              <input
                type="search"
                aria-label="Search system design questions"
                placeholder="Search by title or topic"
                value={questionSearch}
                onChange={(event) => setQuestionSearch(event.target.value)}
              />
            </label>
            <div className={session ? 'design-catalog in-session' : 'design-catalog'}>
              {!visibleQuestions.length && questionSearch.trim() && <p>No matching questions.</p>}
              {visibleQuestions.map(({ problem, access }) => (
                <button
                  key={problem.id}
                  className={`problem-card ${session?.problem_id === problem.id ? 'active' : ''}`}
                  disabled={busy || access.locked}
                  onClick={() =>
                    void action(() => {
                      if (access.designId) return window.interview.activateDesign(access.designId);
                      if (access.browser) return window.interview.openProQuestion(problem.id);
                      return window.interview.startDesign(problem.id);
                    })
                  }
                >
                  <span className="problem-title">{access.label}</span>
                  <span className={`difficulty ${problem.difficulty}`}>
                    {problem.difficulty} · {problem.time_budget_minutes} min
                  </span>
                </button>
              ))}
            </div>
          </details>
          {!session && (
            <p className="empty-small">
              Choose a question to draw a diagram and explain your design. You can work offline.
            </p>
          )}
          {session && (
            <div className="design-requirements">
              <h2>{session.brief.title}</h2>
              <details
                open={!guidedView}
                key={guidedView ? 'guided-requirements' : 'full-requirements'}
              >
                <summary hidden={!guidedView}>Question and constraints</summary>
                <Markdown text={session.brief.brief_md} />
                <h3>Requirements</h3>
                <ul>
                  {session.brief.requirements.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
                <h3>Constraints</h3>
                <ul>
                  {session.brief.constraints.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              </details>
              {session.brief.starter_diagram ? (
                <details key={session.id}>
                  <summary>Follow-up 1</summary>
                  <p>{session.brief.scenarios[0]}</p>
                  <details>
                    <summary>Follow-up 2</summary>
                    <p>{session.brief.scenarios[1]}</p>
                  </details>
                </details>
              ) : (
                <details>
                  <summary>Changed requirements & failure scenarios</summary>
                  <ul>
                    {session.brief.scenarios.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                </details>
              )}
              {finished && !!session.worked_design?.length && (
                <details key={session.id + '-answer'}>
                  <summary>Worked design</summary>
                  {session.worked_design.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </details>
              )}
              <WordingReport id={session.brief.id} kind="design" />
              <p className="tiny muted">
                Question revision {session.brief.revision.slice(0, 10)} · pinned to this attempt
              </p>
              <button
                className="secondary small"
                disabled={
                  busy ||
                  (offline &&
                    snapshot.designProblems.some(
                      (q) => q.id === session.problem_id && q.tier === 'pro',
                    ))
                }
                onClick={() =>
                  void action(() => window.interview.startDesign(session.problem_id, true))
                }
              >
                New attempt
              </button>
            </div>
          )}
          {!!snapshot.designSessions.length && (
            <details className="design-attempts">
              <summary>Saved attempts ({snapshot.designSessions.length})</summary>
              {[...snapshot.designSessions].reverse().map((item) => (
                <button
                  className="secondary small"
                  key={item.id}
                  disabled={busy}
                  onClick={() => void action(() => window.interview.activateDesign(item.id))}
                >
                  {item.brief.title} · {item.status === 'completed' ? 'finished' : 'draft'} ·{' '}
                  {new Date(item.started_at).toLocaleDateString()}
                </button>
              ))}
            </details>
          )}
        </aside>
        <main className="design-canvas-column">
          <div className="design-toolbar">
            <span>{guidedView ? 'Guided interview' : 'Design workspace'}</span>
            {ready && (
              <>
                <select
                  aria-label="Practice mode"
                  value={draft.practiceMode}
                  disabled={busy || locked}
                  onChange={(event) =>
                    change({
                      ...draft,
                      practiceMode: event.target.value as DesignDraft['practiceMode'],
                    })
                  }
                >
                  <option value="guided">Guided</option>
                  <option value="mock">Mock</option>
                </select>
                {draft.practiceMode === 'guided' && (
                  <button
                    className="secondary small"
                    onClick={() => {
                      localStorage.setItem(
                        'design-workspace-view',
                        fullWorkspace ? 'guided' : 'full',
                      );
                      setFullWorkspace(!fullWorkspace);
                    }}
                  >
                    {fullWorkspace ? 'Guided steps' : 'Full workspace'}
                  </button>
                )}
                {guidedView && (
                  <button
                    className="secondary small"
                    onClick={() => setTab(tab === 'coach' ? 'notes' : 'coach')}
                  >
                    {tab === 'coach' ? 'Hide coach' : offline ? 'Show hints' : 'Show coach'}
                  </button>
                )}
                <button
                  className="secondary small"
                  disabled={locked || actions.closing}
                  aria-label={running ? 'Pause timer' : 'Start timer'}
                  onClick={() => setRunning(!running)}
                >
                  {duration} · {running ? 'Pause' : 'Start'}
                </button>
                <button
                  className="secondary small"
                  disabled={busy || locked}
                  onClick={() => void action(() => window.interview.checkpointDesign())}
                >
                  Checkpoint
                </button>
                <button
                  className="secondary small"
                  disabled={busy}
                  ref={historyButton}
                  onClick={() =>
                    void action(async () => setHistory(await window.interview.designCheckpoints()))
                  }
                >
                  History
                </button>
                <select
                  aria-label="Export design"
                  value=""
                  disabled={busy}
                  onChange={(event) => {
                    const format = event.target.value as 'excalidraw' | 'workspace' | 'png';
                    if (format) void action(() => exportDesign(format));
                  }}
                >
                  <option value="">Export…</option>
                  <option value="excalidraw">Excalidraw file</option>
                  <option value="workspace">Canvas & notes</option>
                  <option value="png">PNG image</option>
                </select>
              </>
            )}
          </div>
          {guidedView && (
            <GuidedDesign
              key={session.id}
              brief={session.brief}
              draft={draft}
              locked={locked || busy}
              readOnlyStage={readOnlyStage}
              onReadOnlyStage={setReadOnlyStage}
              onChange={change}
              onReview={() =>
                void action(async () => {
                  await window.interview.reviewDesign();
                  setTab('review');
                })
              }
            />
          )}
          {ready && showCanvas && (
            <div className="design-palette" aria-label="Architecture components">
              {session.brief.starter_diagram &&
                !draft.scene.elements.some((item) => !item.isDeleted) && (
                  <button className="secondary small" disabled={locked} onClick={insertStarter}>
                    Add starter diagram
                  </button>
                )}
              {palette.map((kind) => (
                <button
                  className="secondary small"
                  key={kind}
                  disabled={locked}
                  onClick={() => addComponent(kind)}
                >
                  + {kind}
                </button>
              ))}
            </div>
          )}
          <div className="design-canvas" data-testid="design-canvas" hidden={!showCanvas}>
            {ready ? (
              <Excalidraw
                key={session.id}
                excalidrawAPI={(value) => {
                  api.current = value;
                }}
                initialData={
                  {
                    ...draft.scene,
                    libraryItems: library as unknown as LibraryItems,
                  } as unknown as ExcalidrawInitialDataState
                }
                onLibraryChange={(items) => {
                  if (draftsFrozen() || !latestLibrary.current) return;
                  const value = structuredClone(items) as unknown as DesignLibrary;
                  if (JSON.stringify(value) === JSON.stringify(latestLibrary.current)) return;
                  latestLibrary.current = value;
                  saveLibrary(snapshot.workspaceId, value);
                }}
                onChange={(elements, state, files) => {
                  if (locked || !latest.current) return;
                  const scene = sceneData(elements, state, files, latest.current.scene);
                  if (JSON.stringify(scene) === JSON.stringify(latest.current.scene)) return;
                  const update = { ...latest.current, scene };
                  if (
                    update.guided?.compared.includes('path') &&
                    designEvidenceChanged(latest.current, update)
                  ) {
                    update.guided = {
                      ...update.guided,
                      compared: update.guided.compared.filter((key) => key !== 'path'),
                    };
                  }
                  change(update);
                }}
                viewModeEnabled={locked}
                theme={canvasTheme}
                handleKeyboardGlobally={false}
                validateEmbeddable={false}
                onLinkOpen={(_element, event) => event.preventDefault()}
                UIOptions={{
                  canvasActions: {
                    loadScene: false,
                    saveToActiveFile: false,
                    saveAsImage: false,
                    export: false,
                    toggleTheme: false,
                  },
                }}
              >
                <MainMenu>
                  <MainMenu.DefaultItems.ClearCanvas />
                </MainMenu>
              </Excalidraw>
            ) : (
              <div className="design-empty">
                <Sparkles size={28} />
                <h1>Make your reasoning visible.</h1>
                <p>Choose a question. Sketch your architecture and explain the tradeoffs.</p>
                {session && !loadError && !error && <p>Loading saved canvas…</p>}
              </div>
            )}
          </div>
        </main>
        <aside className="design-notes-panel">
          <div className="design-panel-tabs">
            {(['notes', 'review', 'coach'] as const).map((value) => (
              <button
                className={tab === value ? 'active' : ''}
                key={value}
                onClick={() => setTab(value)}
              >
                {offline && value === 'coach' ? 'Hints' : value}
              </button>
            ))}
          </div>
          {tab === 'notes' && !guidedView && (
            <div className="design-notes">
              {ready ? (
                noteSections.map(({ key, title }) => (
                  <label key={key}>
                    {title}
                    <textarea
                      aria-label={title}
                      value={draft.notes[key]}
                      maxLength={5000}
                      disabled={locked}
                      placeholder={session.brief.rubric.find((item) => item.key === key)?.prompt}
                      onChange={(event) => {
                        const guided = draft.guided;
                        change({
                          ...draft,
                          notes: { ...draft.notes, [key]: event.target.value },
                          ...(guided && {
                            guided: {
                              ...guided,
                              compared: guided.compared.filter(
                                (stage) =>
                                  !Object.entries(guidedNoteKeys).some(
                                    ([step, note]) => stage === step && note === key,
                                  ),
                              ),
                            },
                          }),
                        });
                      }}
                    />
                  </label>
                ))
              ) : (
                <p className="empty-small">
                  Your requirements, decisions and failure-mode notes live here.
                </p>
              )}
            </div>
          )}
          {tab === 'review' && (
            <div className="design-review">
              <h2>Checkpoint notes</h2>
              <p className="muted">
                Compare your notes and diagram with each question. This review gives no score.
              </p>
              {session?.review ? (
                <>
                  {stale && (
                    <p className="design-warning">
                      Older checkpoint—review again after your edits.
                    </p>
                  )}
                  {session.review.items.map((item) => (
                    <section key={item.key}>
                      <h3>
                        {item.title}{' '}
                        <span className="review-status">
                          {item.evidence.trim() ? 'Notes saved' : 'No notes'}
                        </span>
                      </h3>
                      <p>{item.question}</p>
                      {item.evidence.trim() && <blockquote>{item.evidence}</blockquote>}
                    </section>
                  ))}
                </>
              ) : (
                <p>Save a review checkpoint when you want to reflect on your explanations.</p>
              )}
              <button
                className="primary small"
                disabled={!ready || busy || locked}
                onClick={() => void action(() => window.interview.reviewDesign())}
              >
                Review checkpoint
              </button>
              <button
                className="secondary small"
                disabled={!session?.review || stale || busy || locked}
                onClick={() =>
                  void action(async () => {
                    setRunning(false);
                    await window.interview.finishDesign();
                  })
                }
              >
                {finished ? 'Session finished' : 'Finish practice'}
              </button>
            </div>
          )}
          {tab === 'coach' && (
            <>
              <div className="coach-mode">
                {offline
                  ? 'BUILT-IN HINTS'
                  : snapshot.settings.provider === 'disabled'
                    ? 'AI OFF · CURATED HINTS AVAILABLE'
                    : 'OPTIONAL AI · READ-ONLY CHECKPOINT CONTEXT'}
              </div>
              {!offline && shortenedLabels && (
                <p className="design-warning">
                  Long labels are shortened and marked in checkpoint/coach summaries. Full text
                  stays in your canvas and exports; the coach cannot read text inside images.
                </p>
              )}
              <div className="chat-history">
                {offline && (
                  <div className="coach-welcome">
                    <h3>Design hints</h3>
                    <p>
                      In guided practice, choose One curated hint for a clue from the question
                      author. You can save diagrams, notes, and review checkpoints on this computer.
                    </p>
                  </div>
                )}
                {!offline && !session?.chat.length && (
                  <div className="coach-welcome">
                    <h3>A coach, not an architect for you.</h3>
                    <p>
                      Ask a focused question. The coach reads an immutable checkpoint and cannot
                      change your canvas or finish your session.
                    </p>
                  </div>
                )}
                {!offline && session && (
                  <ProviderChat
                    questionId={session.id}
                    context={{
                      title: session.brief.title,
                      description: session.brief.brief_md,
                      draftLabel: 'Design notes',
                      draftToggle: 'Include my design notes',
                      draft: noteSections
                        .filter((section) => draft?.notes[section.key])
                        .map((section) => section.title + ': ' + draft?.notes[section.key])
                        .join('\n'),
                    }}
                  />
                )}
                {session?.chat.map((item) => (
                  <ChatMessage item={item} key={item.id} />
                ))}
                <div ref={chatEnd} />
              </div>
              {!offline && (
                <div className="chat-composer">
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (message.trim())
                        void action(async () => {
                          const text = message;
                          setMessage((current) => (current === text ? '' : current));
                          try {
                            await window.interview.chat(text);
                          } catch (error) {
                            setMessage((current) => current || text);
                            throw error;
                          }
                        });
                    }}
                  >
                    <textarea
                      aria-label="Message the design coach"
                      value={message}
                      maxLength={8000}
                      disabled={!ready || locked || snapshot.settings.provider === 'disabled'}
                      placeholder="Ask one focused question…"
                      onChange={(event) => setMessage(event.target.value)}
                    />
                    <div className="composer-footer">
                      <span>Checkpoint attached on send</span>
                      {snapshot.chatId ? (
                        <button
                          type="button"
                          className="send-button stop"
                          aria-label="Stop coach"
                          disabled={chatStop.stopping || actions.closing}
                          onClick={() => void chatStop.stop()}
                        >
                          <Square size={13} />
                        </button>
                      ) : (
                        <button
                          className="send-button"
                          aria-label="Send design message"
                          disabled={
                            busy ||
                            !message.trim() ||
                            !ready ||
                            locked ||
                            snapshot.settings.provider === 'disabled'
                          }
                        >
                          <Send size={14} />
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              )}
            </>
          )}
          <div className="design-panel-actions">
            {!offline && (
              <button
                className="secondary small"
                title="Examine a new checkpoint. Scores are model estimates."
                disabled={
                  !ready ||
                  busy ||
                  locked ||
                  snapshot.connection !== 'connected' ||
                  snapshot.settings.provider === 'disabled'
                }
                onClick={() =>
                  void action(async () => {
                    setTab('coach');
                    await window.interview.grade();
                  })
                }
              >
                AI review
              </button>
            )}
            <button
              className="secondary small"
              disabled={!ready || busy || locked || draft?.practiceMode === 'mock'}
              onClick={() =>
                void action(async () => {
                  setTab('coach');
                  await window.interview.designHint();
                })
              }
            >
              One curated hint
            </button>
            <button
              className="primary small"
              disabled={!ready || busy || locked}
              onClick={() =>
                void action(async () => {
                  await window.interview.reviewDesign();
                  setTab('review');
                })
              }
            >
              Review
            </button>
          </div>
        </aside>
      </div>
      {(loadError || error || snapshot.error) && (
        <div className="error-bar" role="alert">
          <span>{[loadError, error || snapshot.error].filter(Boolean).join(' · ')}</span>
          {(loadError || (session && !snapshot.designSessionVerified)) && (
            <button className="secondary small" disabled={busy} onClick={retryLoad}>
              Retry canvas load
            </button>
          )}
          {(error || snapshot.error) && (!offline || snapshot.connection !== 'connected') && (
            <button
              className="secondary small"
              disabled={busy}
              onClick={() => void action(() => window.interview.reconnect())}
            >
              {offline ? 'Retry local server' : 'Reconnect'}
            </button>
          )}
        </div>
      )}
      <footer className="statusbar">
        <span>
          {offline
            ? 'Practicing offline'
            : snapshot.connection === 'connected'
              ? `MCP connected · ${snapshot.designProblems.length} system design questions`
              : 'MCP disconnected'}
        </span>
        <span>
          {session
            ? finished
              ? 'Finished · read only'
              : locked
                ? 'The app must read and save the session status before changes.'
                : saved
            : 'Ready'}{' '}
          · Images stored locally · No hosting bill
        </span>
      </footer>
      {settingsOpen && (
        <SettingsDialog
          settings={snapshot.settings}
          beforeAction={flush}
          onClose={() => setSettingsOpen(false)}
          onSave={async (settings) => {
            await flush();
            await window.interview.updateSettings(settings);
          }}
        />
      )}
      {history && (
        <Modal
          className="settings-modal"
          aria-label="Design checkpoint history"
          returnFocus={historyButton.current}
          onDismiss={() => setHistory(null)}
          canDismiss={!busy}
        >
          <header>
            <h2>Immutable checkpoints</h2>
            <button
              className="icon-button"
              aria-label="Close history"
              disabled={busy}
              onClick={() => setHistory(null)}
            >
              <X size={18} />
            </button>
          </header>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="design-history-content">
            {!history.length && <p>No checkpoints yet.</p>}
            {history.map((item) => (
              <div className="design-history-item" key={item.id}>
                <span>
                  {item.label} · {new Date(item.created_at).toLocaleString()}
                </span>
                <button
                  className="secondary small"
                  disabled={busy || locked}
                  onClick={() =>
                    void action(async () => {
                      const value = await window.interview.restoreDesignCheckpoint(item.id);
                      latest.current = value;
                      setDraft(value);
                      api.current?.updateScene({
                        elements: value.scene.elements as unknown as readonly ExcalidrawElement[],
                        appState: { ...api.current.getAppState(), ...value.scene.appState },
                      });
                      if (Object.keys(value.scene.files).length)
                        api.current?.addFiles(
                          Object.values(value.scene.files) as unknown as Parameters<
                            ExcalidrawImperativeAPI['addFiles']
                          >[0],
                        );
                      setHistory(null);
                    })
                  }
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
