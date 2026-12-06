import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { applyDocxChangesDetailed, parseDocxNodes } from '@resume-alterer/document-core';
import { BYOK_PROVIDER_PRESETS } from '@resume-alterer/ai-core';
import { useAppStore, type ActiveTab } from './store/useAppStore';
import { TailoringChatBox } from './components/TailoringChatBox';
import {
  BatteryAnalyzeButton,
  PillarMeter,
  ScoreRing,
  SegmentedControl,
  StatusDotPill,
  SurfaceCard,
} from './components/ui';
import { loadEncryptedCredentials, saveEncryptedCredentials } from './utils/keyVault';

const DocxPreviewPane = lazy(() =>
  import('./components/DocxPreviewPane').then((m) => ({ default: m.DocxPreviewPane }))
);

const TAB_ORDER: Record<ActiveTab, number> = {
  input: 0,
  match: 1,
  review: 2,
  preview: 3,
};

type MatchFilter = 'all' | 'not_found' | 'supported';
type ReviewFilter = 'all' | 'Skills' | 'Professional Summary' | 'Experience';

export default function App() {
  const store = useAppStore();
  const workerRef = useRef<Worker | null>(null);
  const navigateAfterRunRef = useRef(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [previewOriginal, setPreviewOriginal] = useState(false);
  const [matchFilter, setMatchFilter] = useState<MatchFilter>('all');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [isDraggingDocx, setIsDraggingDocx] = useState(false);
  const [navHistory, setNavHistory] = useState<{ prev: ActiveTab; curr: ActiveTab }>({
    prev: store.activeTab,
    curr: store.activeTab,
  });

  if (store.activeTab !== navHistory.curr) {
    setNavHistory({ prev: navHistory.curr, curr: store.activeTab });
  }

  const stageAnimClass =
    navHistory.prev === navHistory.curr
      ? 'animate-studio-in'
      : TAB_ORDER[navHistory.curr] >= TAB_ORDER[navHistory.prev]
        ? 'animate-stage-forward'
        : 'animate-stage-backward';

  const currentPreset =
    BYOK_PROVIDER_PRESETS.find((p) => p.provider === store.byokProvider) ??
    BYOK_PROVIDER_PRESETS[0];

  useEffect(() => {
    const onOnline = () => store.setOnline(true);
    const onOffline = () => store.setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const worker = new Worker(new URL('./workers/ai.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    void loadEncryptedCredentials().then((creds) => {
      if (creds) {
        useAppStore.getState().restoreEncryptedSession(creds);
      }
    });

    worker.onmessage = (e) => {
      const msg = e.data;
      if (msg.type === 'BYOK_VERIFIED') {
        const state = useAppStore.getState();
        const preset =
          BYOK_PROVIDER_PRESETS.find((p) => p.provider === msg.provider) ??
          BYOK_PROVIDER_PRESETS[0];
        void saveEncryptedCredentials({
          provider: msg.provider,
          apiKey: state.byokApiKey,
          model: msg.model,
          customBaseUrl: state.byokCustomBaseUrl,
          availableModels: msg.availableModels,
        });
        store.setByokConnection(
          'connected',
          `Connected to ${preset.label} (${msg.model})`,
          msg.model,
          msg.availableModels
        );
      } else if (msg.type === 'BYOK_ERROR') {
        store.setByokConnection('error', msg.message);
      } else if (msg.type === 'PROGRESS') {
        store.setProcessing(true, msg.message, typeof msg.progress === 'number' ? msg.progress : undefined);
      } else if (msg.type === 'PIPELINE_RESULT') {
        store.setPipelineResult(msg.result);
        store.setProcessing(false, null);
        if (navigateAfterRunRef.current) {
          navigateAfterRunRef.current = false;
          store.setActiveTab('match');
        }
      } else if (msg.type === 'ERROR') {
        navigateAfterRunRef.current = false;
        store.setError(msg.message);
        store.setProcessing(false, null);
      }
    };

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      worker.terminate();
    };
  }, []);

  function dispatchPipeline(instructions: string[] = store.userInstructions) {
    workerRef.current?.postMessage({
      type: 'RUN_PIPELINE',
      nodes: store.nodes,
      jdText: store.jdText,
      mode: store.runtimeMode,
      userInstructions: instructions,
      byokConfig:
        store.runtimeMode === 'byok-llm'
          ? {
              provider: store.byokProvider,
              apiKey: store.byokApiKey,
              model: store.byokModel,
              customBaseUrl: store.byokCustomBaseUrl,
            }
          : undefined,
    });
  }

  // Ensure modifiedBuffer is always built when viewing Export tab
  useEffect(() => {
    if (store.activeTab === 'preview' && store.originalBuffer && !store.modifiedBuffer) {
      void buildModifiedDocx();
    }
  }, [store.activeTab, store.originalBuffer, store.modifiedBuffer]);

  async function handleFileUpload(file: File) {
    if (useAppStore.getState().originalBuffer) {
      return;
    }
    try {
      if (!file.name.toLowerCase().endsWith('.docx')) {
        store.setError('Please upload a .docx resume. Both DOCX and exact PDF exports are supported.');
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = await parseDocxNodes(bytes);
      store.setDocument(file.name, bytes, parsed.nodes, parsed.warnings);
    } catch (err) {
      store.setError(err instanceof Error ? err.message : 'Failed to parse DOCX file.');
    }
  }

  async function handleJdFileUpload(file: File) {
    try {
      const text = await file.text();
      store.setJdText(text);
    } catch {
      store.setError('Unable to read job description file.');
    }
  }

  async function handleLoadSample() {
    const { createSampleResumeDocx, SAMPLE_JD_TEXT } = await import('./utils/sampleDocx');
    if (!useAppStore.getState().originalBuffer) {
      const sampleBuf = await createSampleResumeDocx();
      const parsed = await parseDocxNodes(sampleBuf);
      store.setDocument('sample-resume.docx', sampleBuf, parsed.nodes, parsed.warnings);
    }
    if (!useAppStore.getState().jdText.trim()) {
      store.setJdText(SAMPLE_JD_TEXT);
    }
  }

  async function handleLoadSampleJd() {
    const { SAMPLE_JD_TEXT } = await import('./utils/sampleDocx');
    store.setJdText(SAMPLE_JD_TEXT);
  }

  function handleVerifyApiKey() {
    if (!store.byokApiKey.trim()) {
      store.setByokConnection('error', 'Enter an API key to verify.');
      return;
    }
    store.setError(null);
    store.setByokConnection('verifying', `Connecting to ${currentPreset.label}...`);
    workerRef.current?.postMessage({
      type: 'TEST_BYOK',
      config: {
        provider: store.byokProvider,
        apiKey: store.byokApiKey,
        model: store.byokModel,
        customBaseUrl: store.byokCustomBaseUrl,
      },
    });
  }

  function handleRunAnalysis() {
    if (!store.originalBuffer || !store.jdText.trim()) {
      store.setError('Upload a .docx resume and add a job description first.');
      return;
    }
    store.setError(null);
    navigateAfterRunRef.current = true;
    store.setProcessing(true, 'Starting ATS & JD analysis...', 10);
    dispatchPipeline(store.userInstructions);
  }

  function handleSendChatInstruction(text: string) {
    if (!store.originalBuffer || !store.jdText.trim()) return;
    store.addUserInstruction(text);
    const nextInstructions = [...store.userInstructions, text];
    store.setError(null);
    store.setProcessing(true, 'Refreshing redesign...', 10);
    dispatchPipeline(nextInstructions);
  }

  function handleClearChat() {
    store.clearChat();
    if (store.originalBuffer && store.jdText.trim().length >= 20) {
      store.setProcessing(true, 'Resetting to baseline...', 10);
      dispatchPipeline([]);
    }
  }

  async function buildModifiedDocx() {
    if (!store.originalBuffer) return null;
    const approved = store.proposals.filter(
      (p) => p.status === 'approved' || p.status === 'edited'
    );
    const patches = approved.map((p) => ({
      docNodeId: p.docNodeId,
      newText: p.useConcise ? p.conciseText : p.proposedText,
    }));
    const res = await applyDocxChangesDetailed(store.originalBuffer, patches);
    store.setModifiedBuffer(res.buffer, res.appliedCount);
    return res.buffer;
  }

  async function handleBuildExportPreview() {
    if (!store.originalBuffer) return;
    await buildModifiedDocx();
    setPreviewOriginal(false);
    store.setActiveTab('preview');
  }

  async function handleDownloadDocx() {
    const buf = store.modifiedBuffer ?? (await buildModifiedDocx()) ?? store.originalBuffer;
    if (!buf) return;
    const blob = new Blob([buf.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = store.fileName
      ? store.fileName.replace(/\.docx$/i, '-tailored.docx')
      : 'tailored-resume.docx';
    a.click();
    URL.revokeObjectURL(url);
  }

  const approvedCount = useMemo(
    () => store.proposals.filter((p) => p.status === 'approved' || p.status === 'edited').length,
    [store.proposals]
  );

  const navTabs: Array<{ id: ActiveTab; label: string; badge?: string | number; disabled?: boolean }> = [
    { id: 'input', label: '1. Source' },
    {
      id: 'match',
      label: '2. ATS Studio',
      badge: store.atsAudit ? store.atsAudit.overallScore : undefined,
      disabled: !store.matchMatrix,
    },
    {
      id: 'review',
      label: '3. Refine',
      badge: store.proposals.length || undefined,
      disabled: !store.matchMatrix,
    },
    { id: 'preview', label: '4. Export', disabled: !store.originalBuffer },
  ];

  const filteredMatchItems = useMemo(
    () =>
      (store.matchMatrix?.items ?? []).filter((item) => {
        if (matchFilter === 'all') return true;
        return item.status === matchFilter;
      }),
    [store.matchMatrix, matchFilter]
  );

  const hasDocument = Boolean(store.originalBuffer && store.fileName);
  const jdTrimmed = store.jdText.trim();
  const jdWordCount = useMemo(() => (jdTrimmed ? jdTrimmed.split(/\s+/).length : 0), [jdTrimmed]);
  const bulletCount = useMemo(() => store.nodes.filter((n) => n.isListItem).length, [store.nodes]);
  const tableCellCount = useMemo(() => store.nodes.filter((n) => n.inTable).length, [store.nodes]);
  const fileSizeKb = store.originalBuffer
    ? Math.max(1, Math.round(store.originalBuffer.byteLength / 1024))
    : 0;
  const previewNodes = useMemo(
    () => store.nodes.filter((n) => n.text.trim().length > 0).slice(0, 4),
    [store.nodes]
  );

  const filteredProposals = useMemo(
    () =>
      store.proposals.filter((p) => {
        if (reviewFilter === 'all') return true;
        if (reviewFilter === 'Experience') {
          return p.sectionLabel !== 'Skills' && p.sectionLabel !== 'Professional Summary';
        }
        return p.sectionLabel === reviewFilter;
      }),
    [store.proposals, reviewFilter]
  );

  return (
    <div className="min-h-screen bg-[#F9F9FB] text-zinc-900">
      {/* Apple-style Translucent Frosted Top Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-zinc-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between gap-4 px-6 sm:px-10">
          <div className="flex items-center gap-3">
            <img
              src="./logo.svg"
              alt="Resume Alterer"
              className="h-8 w-8 rounded-lg shadow-xs"
            />
            <span className="text-lg font-semibold tracking-tight text-zinc-900">
              Resume Alterer
            </span>
          </div>

          <div className="hidden md:block">
            <SegmentedControl
              items={navTabs}
              value={store.activeTab}
              onChange={(tab) => {
                if (tab === 'preview') {
                  void handleBuildExportPreview();
                } else {
                  store.setActiveTab(tab);
                }
              }}
            />
          </div>

          <div className="flex items-center gap-2.5">
            {store.isProcessing && (
              <StatusDotPill tone="info">
                {store.statusMessage ?? 'Working...'}
              </StatusDotPill>
            )}
            <StatusDotPill
              tone={store.byokStatus === 'connected' ? 'success' : 'warning'}
              onClick={() => {
                store.setActiveTab('input');
                store.setShowApiPanel(!store.showApiPanel);
              }}
              title="Configure AI provider key"
            >
              {store.byokStatus === 'connected'
                ? `${currentPreset.label}`
                : 'Connect AI'}
            </StatusDotPill>
            {(store.originalBuffer || store.jdText) && (
              <button
                onClick={store.clearAllLocalData}
                className="rounded-full px-3.5 py-1.5 text-sm font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Mobile Segmented Nav */}
        <div className="flex justify-center border-t border-zinc-200/60 px-4 py-2 md:hidden">
          <SegmentedControl
            items={navTabs}
            value={store.activeTab}
            onChange={(tab) => {
              if (tab === 'preview') {
                void handleBuildExportPreview();
              } else {
                store.setActiveTab(tab);
              }
            }}
          />
        </div>
      </header>

      <main className="mx-auto max-w-[1480px] px-6 py-7 sm:px-10 sm:py-8">
        {store.errorMessage && (
          <div className="no-print mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-800">
            {store.errorMessage}
          </div>
        )}

        {/* STAGE 1: SOURCE */}
        {store.activeTab === 'input' && (
          <div key="stage-input" className={`${stageAnimClass} space-y-6`}>
            {/* Clean Architectural Hero */}
            <div className="rounded-3xl border border-zinc-200/80 bg-white px-8 py-7 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_12px_32px_-12px_rgba(0,0,0,0.05)]">
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200/80 bg-zinc-50 px-3.5 py-1 text-sm font-medium tracking-tight text-zinc-600">
                  <span className="h-2 w-2 rounded-full bg-blue-600" />
                  Surgical OOXML Studio · Word In → Word &amp; Exact PDF Out
                </div>
                <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl">
                  Tailor your resume without breaking layout.
                </h1>
                <p className="max-w-3xl text-base leading-relaxed text-zinc-600">
                  Import a <span className="font-semibold text-zinc-900">.docx</span> resume, add the target job description, and refine across 6 ATS pillars before exporting Word or exact PDF.
                </p>
              </div>
            </div>

            {store.showApiPanel && (
              <SurfaceCard className="p-6">
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold tracking-tight text-zinc-900">
                      AI Engine Configuration
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500">
                      Leave Model blank to auto-detect the best available model on your key. Encrypted locally with Web Crypto (AES-GCM) so you stay connected on future visits.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {store.byokStatus === 'connected' && (
                      <>
                        <button
                          onClick={store.forgetSavedApiKey}
                          className="rounded-full border border-zinc-200 px-3.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          Forget Key
                        </button>
                        <button
                          onClick={() => store.setShowApiPanel(false)}
                          className="rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                        >
                          Done
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-12">
                  <div className="md:col-span-3">
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">
                      Provider
                    </label>
                    <select
                      value={store.byokProvider}
                      onChange={(e) => {
                        const next = BYOK_PROVIDER_PRESETS.find(
                          (p) => p.provider === e.target.value
                        );
                        if (next) store.setByokProvider(next.provider);
                      }}
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50/60 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none"
                    >
                      {BYOK_PROVIDER_PRESETS.map((p) => (
                        <option key={p.provider} value={p.provider}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">
                      Model (optional)
                    </label>
                    <input
                      list="byok-model-suggestions"
                      value={store.byokModel}
                      onChange={(e) => store.setByokModel(e.target.value)}
                      placeholder="Auto"
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50/60 px-3.5 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none"
                    />
                    <datalist id="byok-model-suggestions">
                      {store.byokAvailableModels.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>

                  <div className="md:col-span-4">
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">
                      API Key
                    </label>
                    <input
                      type="password"
                      value={store.byokApiKey}
                      onChange={(e) => store.setByokApiKey(e.target.value)}
                      placeholder={currentPreset.keyPlaceholder}
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50/60 px-3.5 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="flex items-end md:col-span-2">
                    <button
                      onClick={handleVerifyApiKey}
                      disabled={store.byokStatus === 'verifying'}
                      className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-all duration-200 hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-50"
                    >
                      {store.byokStatus === 'verifying' ? 'Verifying...' : 'Connect'}
                    </button>
                  </div>
                </div>

                {store.byokProvider === 'custom' && (
                  <div className="mt-3">
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">
                      Custom OpenAI-Compatible Base URL
                    </label>
                    <input
                      type="url"
                      value={store.byokCustomBaseUrl}
                      onChange={(e) => store.setByokCustomBaseUrl(e.target.value)}
                      placeholder="https://api.groq.com/openai/v1 or http://localhost:11434/v1"
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50/60 px-3.5 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                {store.byokStatus === 'verifying' && (
                  <div className="mt-4">
                    <StatusDotPill tone="info">{store.byokMessage}</StatusDotPill>
                  </div>
                )}

                {store.byokStatus === 'error' && store.byokMessage && (
                  <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                    {store.byokMessage}
                  </div>
                )}
              </SurfaceCard>
            )}

            <div className="grid items-stretch gap-6 lg:grid-cols-12">
              {/* LEFT PANE: RESUME VAULT (Locks picker once uploaded; re-enables picker when removed) */}
              <SurfaceCard className="flex min-h-[540px] flex-col p-7 lg:col-span-5">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight text-zinc-900">
                      Source Resume
                    </h2>
                    <p className="mt-0.5 text-sm text-zinc-500">
                      {hasDocument
                        ? 'Loaded and ready for tailoring'
                        : 'Word .docx format preserves styles, tables & icons'}
                    </p>
                  </div>

                  {!hasDocument && (
                    <button
                      type="button"
                      onClick={() => void handleLoadSample()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-blue-50/70 px-4 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 active:scale-[0.98]"
                    >
                      <Sparkles className="h-4 w-4" />
                      Try Sample
                    </button>
                  )}
                </div>

                {!hasDocument ? (
                  <div className="flex flex-1 flex-col justify-between gap-5">
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingDocx(true);
                      }}
                      onDragLeave={() => setIsDraggingDocx(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingDocx(false);
                        const f = e.dataTransfer.files?.[0];
                        if (f) void handleFileUpload(f);
                      }}
                      className={`group flex flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all duration-200 ${
                        isDraggingDocx
                          ? 'border-blue-500 bg-blue-50/60'
                          : 'border-zinc-300/90 bg-zinc-50/60 hover:border-zinc-900/40 hover:bg-zinc-50'
                      }`}
                    >
                      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-200/90 bg-white text-zinc-900 shadow-sm transition-transform duration-200 group-hover:scale-105">
                        <Upload className="h-6 w-6 stroke-[1.75]" />
                      </div>
                      <span className="text-xl font-semibold tracking-tight text-zinc-900">
                        Drop your .docx resume here
                      </span>
                      <span className="mt-2 max-w-sm text-base leading-relaxed text-zinc-500">
                        Click to choose a Word file from your device, or drag and drop it here.
                      </span>
                      <span className="mt-5 inline-flex items-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-base font-medium text-white transition group-hover:bg-zinc-800">
                        Select .docx File
                      </span>
                      <input
                        type="file"
                        accept=".docx"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.currentTarget.value = '';
                          if (f) void handleFileUpload(f);
                        }}
                      />
                    </label>

                    <div className="grid grid-cols-3 gap-3 border-t border-zinc-100 pt-4">
                      <div className="rounded-xl bg-zinc-50/90 px-3.5 py-3">
                        <div className="text-sm font-semibold text-zinc-900">XML Patching</div>
                        <div className="mt-0.5 text-xs text-zinc-500">Original layout intact</div>
                      </div>
                      <div className="rounded-xl bg-zinc-50/90 px-3.5 py-3">
                        <div className="text-sm font-semibold text-zinc-900">Icons &amp; Tables</div>
                        <div className="mt-0.5 text-xs text-zinc-500">Never stripped out</div>
                      </div>
                      <div className="rounded-xl bg-zinc-50/90 px-3.5 py-3">
                        <div className="text-sm font-semibold text-zinc-900">Dual Export</div>
                        <div className="mt-0.5 text-xs text-zinc-500">DOCX &amp; Exact PDF</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* UPLOADED STATE: File picker disabled/unmounted; large Remove button re-enables picker */
                  <div
                    aria-label="Uploaded resume document"
                    className="flex flex-1 flex-col justify-between gap-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center gap-4 rounded-2xl border border-emerald-200/90 bg-emerald-50/60 p-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-white text-emerald-700 shadow-xs">
                          <FileText className="h-6 w-6 stroke-[1.75]" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-base font-semibold text-zinc-900">
                            {store.fileName}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-sm text-zinc-600">
                            <span>{fileSizeKb} KB</span>
                            <span>•</span>
                            <span>Word (.docx)</span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-4 py-3.5">
                          <div className="text-2xl font-semibold tabular-nums text-zinc-900">
                            {store.nodes.length}
                          </div>
                          <div className="mt-0.5 text-sm text-zinc-500">Indexed Blocks</div>
                        </div>
                        <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-4 py-3.5">
                          <div className="text-2xl font-semibold tabular-nums text-zinc-900">
                            {bulletCount}
                          </div>
                          <div className="mt-0.5 text-sm text-zinc-500">Bullets</div>
                        </div>
                        <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-4 py-3.5">
                          <div className="text-2xl font-semibold tabular-nums text-zinc-900">
                            {tableCellCount}
                          </div>
                          <div className="mt-0.5 text-sm text-zinc-500">Table Cells</div>
                        </div>
                      </div>

                      {previewNodes.length > 0 && (
                        <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/50 p-4">
                          <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-zinc-500">
                            <span>Detected Resume Preview</span>
                            <span>Preserved Order</span>
                          </div>
                          <div className="space-y-2.5">
                            {previewNodes.map((n) => (
                              <div
                                key={n.docNodeId}
                                className="flex items-start gap-2.5 text-sm text-zinc-700"
                              >
                                <span className="mt-0.5 shrink-0 rounded bg-zinc-200/80 px-2 py-0.5 text-xs font-semibold uppercase text-zinc-700">
                                  {n.inTable ? 'Cell' : n.isListItem ? 'Bullet' : 'Line'}
                                </span>
                                <span className="line-clamp-1 leading-relaxed">{n.text}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {store.parseWarnings.length > 0 && (
                        <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                          {store.parseWarnings.map((w, idx) => (
                            <p key={idx} className="text-sm text-amber-800">
                              {w}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={store.clearDocument}
                      className="inline-flex w-full items-center justify-center gap-2.5 rounded-full border border-rose-200 bg-rose-50/80 px-6 py-3.5 text-base font-semibold text-rose-700 transition-all hover:border-rose-300 hover:bg-rose-100 active:scale-[0.99]"
                    >
                      <Trash2 className="h-4 w-4" />
                      Remove Resume &amp; Upload Another
                    </button>
                  </div>
                )}
              </SurfaceCard>

              {/* RIGHT PANE: TARGET JOB DESCRIPTION COMPOSER */}
              <SurfaceCard className="flex min-h-[540px] flex-col p-7 lg:col-span-7">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight text-zinc-900">
                      Target Job Description
                    </h2>
                    <p className="mt-0.5 text-sm text-zinc-500">
                      Full requirements yield cleaner keyword extraction and accurate bullet tailoring.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-sm">
                    <label className="cursor-pointer rounded-full border border-zinc-200 bg-white px-4 py-2 font-medium text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.98]">
                      Upload .txt / .md
                      <input
                        type="file"
                        accept=".txt,.md"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.currentTarget.value = '';
                          if (f) void handleJdFileUpload(f);
                        }}
                      />
                    </label>
                    {!store.jdText && (
                      <button
                        type="button"
                        onClick={() => void handleLoadSampleJd()}
                        className="rounded-full border border-zinc-200 bg-white px-4 py-2 font-medium text-blue-600 transition hover:bg-blue-50 active:scale-[0.98]"
                      >
                        Sample JD
                      </button>
                    )}
                    {store.jdText && (
                      <button
                        type="button"
                        onClick={() => store.setJdText('')}
                        className="rounded-full border border-zinc-200 bg-white px-4 py-2 font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  value={store.jdText}
                  onChange={(e) => store.setJdText(e.target.value)}
                  placeholder="Paste the full target job description here (Role title, responsibilities, required skills, stack, qualifications)..."
                  className="min-h-[330px] flex-1 resize-none rounded-2xl border border-zinc-200/90 bg-zinc-50/50 p-5 text-base leading-relaxed text-zinc-900 placeholder-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none"
                />

                <div className="mt-4 space-y-4">
                  {/* Live JD Signal Meter */}
                  <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-4 py-3 text-sm">
                    <span className="font-medium text-zinc-600">
                      {jdWordCount === 0
                        ? 'Waiting for job description input'
                        : jdWordCount < 35
                          ? 'Short snippet — paste complete requirements for best accuracy'
                          : jdWordCount < 100
                            ? 'Good JD detail — ready for 6-pillar analysis'
                            : 'Rich requirement signal — ideal for deep ATS tailoring'}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-zinc-700">
                      {jdWordCount} words · {store.jdText.length} chars
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                    <div className="flex items-center gap-2.5 text-sm text-zinc-600">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          store.byokStatus === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      <span>
                        {store.byokStatus === 'connected'
                          ? `${currentPreset.label}${store.byokModel ? ` · ${store.byokModel}` : ''} active`
                          : 'AI key not connected yet'}
                      </span>
                      <button
                        type="button"
                        onClick={() => store.setShowApiPanel(!store.showApiPanel)}
                        className="font-semibold text-blue-600 hover:text-blue-700"
                      >
                        {store.showApiPanel ? 'Hide Config' : 'Configure'}
                      </button>
                    </div>

                    <BatteryAnalyzeButton
                      isProcessing={store.isProcessing}
                      progress={store.progressPct}
                      statusMessage={store.statusMessage}
                      onClick={handleRunAnalysis}
                    />
                  </div>
                </div>
              </SurfaceCard>
            </div>
          </div>
        )}

        {/* STAGE 2: ATS STUDIO — 12-Column Full-Width Productive Layout */}
        {store.activeTab === 'match' && store.matchMatrix && store.atsAudit && (
          <div key="stage-match" className={`${stageAnimClass} grid gap-6 lg:grid-cols-12`}>
            {/* Left Column (5 cols): Score Ring, Refined JD Signal, High-Impact Improvements */}
            <div className="space-y-6 lg:col-span-5">
              <SurfaceCard className="p-7">
                <div className="space-y-5">
                  <ScoreRing
                    score={store.atsAudit.overallScore}
                    projectedScore={store.atsAudit.projectedScore}
                  />

                  <div className="space-y-2 border-t border-zinc-200/70 pt-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">
                        {store.matchMatrix.roleTitle}
                      </h2>
                      {store.atsAudit.jdRefined?.seniority && (
                        <StatusDotPill tone="neutral">
                          {store.atsAudit.jdRefined.seniority}
                        </StatusDotPill>
                      )}
                    </div>
                    <p className="text-sm leading-relaxed text-zinc-500">
                      {store.atsAudit.disclaimer}
                    </p>
                    <div className="pt-2">
                      <button
                        onClick={() => store.setActiveTab('review')}
                        className="w-full rounded-full bg-zinc-900 px-6 py-3.5 text-base font-semibold text-white transition-all duration-200 hover:bg-zinc-800 active:scale-[0.98]"
                      >
                        Review {store.proposals.length} Tailored Updates
                      </button>
                    </div>
                  </div>
                </div>
              </SurfaceCard>

              <SurfaceCard className="p-6">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xl font-semibold tracking-tight text-zinc-900">
                    Refined Job Signal
                  </h3>
                  <span className="text-sm font-medium text-zinc-400">
                    Noise Filtered
                  </span>
                </div>

                {store.atsAudit.jdRefined && (
                  <div className="space-y-3 text-base">
                    <p className="leading-relaxed text-zinc-600">
                      {store.atsAudit.jdRefined.coreFocus}
                    </p>
                    {store.atsAudit.jdRefined.knockoutCriteria.length > 0 && (
                      <div className="rounded-xl border border-zinc-200/70 bg-zinc-50/70 p-4">
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                          Key Screening Criteria
                        </div>
                        <ul className="space-y-2 text-sm text-zinc-700">
                          {store.atsAudit.jdRefined.knockoutCriteria.map((k, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-900" />
                              <span>{k}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {store.atsAudit.missingKeywords.length > 0 && (
                  <div className="mt-4 border-t border-zinc-200/70 pt-4">
                    <div className="mb-3 flex items-center justify-between text-sm">
                      <span className="font-semibold text-zinc-900">
                        Missing Keywords (tap to add)
                      </span>
                      <button
                        disabled={store.isProcessing}
                        onClick={() =>
                          handleSendChatInstruction(
                            `Incorporate missing JD skills (${store.atsAudit!.missingKeywords.slice(0, 8).join(', ')}) cleanly into Skills, Summary, and Experience.`
                          )
                        }
                        className="font-semibold text-blue-600 hover:text-blue-700 disabled:opacity-40"
                      >
                        Inject All
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {store.atsAudit.missingKeywords.slice(0, 12).map((kw) => (
                        <button
                          key={kw}
                          disabled={store.isProcessing}
                          onClick={() =>
                            handleSendChatInstruction(
                              `Add "${kw}" cleanly into my Skills section and align an experience bullet if relevant.`
                            )
                          }
                          className="rounded-full border border-blue-200/80 bg-blue-50/70 px-3.5 py-1.5 text-sm font-medium text-blue-700 transition-all duration-200 hover:bg-blue-100 active:scale-[0.97] disabled:opacity-40"
                        >
                          + {kw}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </SurfaceCard>

              <SurfaceCard className="p-6">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xl font-semibold tracking-tight text-zinc-900">
                    High-Impact Improvements
                  </h3>
                  <span className="text-sm font-medium text-zinc-400">
                    Priority
                  </span>
                </div>
                <ul className="space-y-2.5 text-base">
                  {store.atsAudit.topWins.map((win, idx) => (
                    <li
                      key={idx}
                      className="flex items-start justify-between gap-3 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-4 py-3 text-zinc-700"
                    >
                      <span className="text-sm leading-relaxed">{win}</span>
                      <button
                        disabled={store.isProcessing}
                        onClick={() => handleSendChatInstruction(win)}
                        className="shrink-0 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-sm font-medium text-zinc-900 transition hover:bg-zinc-100 active:scale-[0.97] disabled:opacity-40"
                      >
                        Apply
                      </button>
                    </li>
                  ))}
                </ul>
                {store.atsAudit.repeatedVerbs.length > 0 && (
                  <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-sm text-amber-800">
                    Repeated openers: <span className="font-semibold">{store.atsAudit.repeatedVerbs.join(', ')}</span>
                  </div>
                )}
              </SurfaceCard>
            </div>

            {/* Right Column (7 cols): 6-Pillar Grid + Prompt + Skill Alignment */}
            <div className="space-y-6 lg:col-span-7">
              <SurfaceCard className="p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-xl font-semibold tracking-tight text-zinc-900">
                    6-Pillar ATS Diagnostic
                  </h3>
                  <span className="text-sm text-zinc-400">Weighted Benchmark</span>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                  {store.atsAudit.pillars.map((pillar) => (
                    <PillarMeter
                      key={pillar.id}
                      label={pillar.label}
                      score={pillar.score}
                      weightPct={pillar.weightPct}
                      summary={pillar.summary}
                    />
                  ))}
                </div>
              </SurfaceCard>

              <TailoringChatBox
                messages={store.chatMessages}
                isProcessing={store.isProcessing}
                onSendInstruction={handleSendChatInstruction}
                onClearChat={handleClearChat}
              />

              <SurfaceCard className="p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-semibold tracking-tight text-zinc-900">
                      Skill &amp; Keyword Alignment
                    </h3>
                    <p className="mt-0.5 text-sm text-zinc-500">
                      Click any missing item to tailor it into your resume.
                    </p>
                  </div>
                  <SegmentedControl
                    items={[
                      { id: 'all', label: 'All', badge: store.matchMatrix.items.length },
                      {
                        id: 'not_found',
                        label: 'Missing',
                        badge: store.matchMatrix.items.filter((i) => i.status === 'not_found').length,
                      },
                      {
                        id: 'supported',
                        label: 'Matched',
                        badge: store.matchMatrix.items.filter((i) => i.status === 'supported').length,
                      },
                    ]}
                    value={matchFilter}
                    onChange={setMatchFilter}
                  />
                </div>

                <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/70">
                  {filteredMatchItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-base transition-colors hover:bg-zinc-50/70"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            item.status === 'supported'
                              ? 'bg-emerald-500'
                              : item.status === 'partially_supported'
                                ? 'bg-amber-500'
                                : 'bg-zinc-300'
                          }`}
                        />
                        <span className="font-medium text-zinc-900">{item.requirement}</span>
                        <span className="text-sm text-zinc-500">{item.notes}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {item.status === 'not_found' ? (
                          <button
                            disabled={store.isProcessing}
                            onClick={() =>
                              handleSendChatInstruction(
                                `Add "${item.requirement}" cleanly into Skills and align relevant bullets.`
                              )
                            }
                            className="rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm font-medium text-blue-700 transition hover:bg-blue-100 active:scale-[0.97]"
                          >
                            + Add to Resume
                          </button>
                        ) : (
                          <span className="text-sm font-medium text-emerald-700">
                            {item.status === 'supported' ? 'Matched' : 'Partial'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            </div>
          </div>
        )}

        {/* STAGE 3: REFINE */}
        {store.activeTab === 'review' && (
          <div key="stage-review" className={`${stageAnimClass} space-y-6`}>
            <TailoringChatBox
              messages={store.chatMessages}
              isProcessing={store.isProcessing}
              onSendInstruction={handleSendChatInstruction}
              onClearChat={handleClearChat}
            />

            <SurfaceCard className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <h2 className="text-xl font-semibold tracking-tight text-zinc-900">
                    Proposed Redesign ({approvedCount} of {store.proposals.length} included)
                  </h2>
                  <p className="text-sm text-zinc-500">
                    Every change preserves your original Word styling and margins.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <SegmentedControl
                    items={[
                      { id: 'all', label: 'All' },
                      { id: 'Professional Summary', label: 'Summary' },
                      { id: 'Skills', label: 'Skills' },
                      { id: 'Experience', label: 'Experience' },
                    ]}
                    value={reviewFilter}
                    onChange={setReviewFilter}
                  />
                  <button
                    onClick={() => void handleBuildExportPreview()}
                    className="rounded-full bg-zinc-900 px-6 py-3 text-base font-semibold text-white transition-all duration-200 hover:bg-zinc-800 active:scale-[0.98]"
                  >
                    Preview &amp; Export
                  </button>
                </div>
              </div>
            </SurfaceCard>

            {filteredProposals.length === 0 && (
              <SurfaceCard className="p-12 text-center text-base text-zinc-400">
                No updates in this filter. Use the Redesign Studio Prompt above to generate changes.
              </SurfaceCard>
            )}

            <div className="space-y-4">
              {filteredProposals.map((p) => {
                const displayProposed = p.useConcise ? p.conciseText : p.proposedText;
                const isApproved = p.status === 'approved' || p.status === 'edited';
                return (
                  <SurfaceCard key={p.changeId} className="cv-auto p-6">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3 text-base">
                        <StatusDotPill tone="info">{p.sectionLabel}</StatusDotPill>
                        <span className="text-sm text-zinc-600">{p.reason}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => store.toggleConcise(p.changeId)}
                          className="rounded-full border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100 active:scale-[0.97]"
                        >
                          {p.useConcise ? 'Concise On' : 'Shorter'}
                        </button>
                        <button
                          onClick={() =>
                            store.updateProposalStatus(
                              p.changeId,
                              isApproved ? 'rejected' : 'approved'
                            )
                          }
                          className={`rounded-full px-4 py-2 text-sm font-medium transition-all duration-200 active:scale-[0.97] ${
                            isApproved
                              ? 'bg-zinc-900 text-white'
                              : 'border border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-100'
                          }`}
                        >
                          {isApproved ? 'Included' : 'Skipped'}
                        </button>
                      </div>
                    </div>

                    {p.flags.length > 0 && (
                      <div className="mb-3 space-y-1.5">
                        {p.flags.map((f, idx) => (
                          <div
                            key={idx}
                            className={`rounded-xl border px-4 py-3 text-sm ${
                              f.severity === 'error'
                                ? 'border-rose-200 bg-rose-50 text-rose-800'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {f.message}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-xl border border-zinc-200/70 bg-zinc-50/70 p-4">
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                          Original
                        </div>
                        <p className="text-base leading-relaxed text-zinc-700">
                          {p.originalText}
                        </p>
                      </div>
                      <div className="rounded-xl border border-blue-200/70 bg-blue-50/30 p-4">
                        <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-blue-600">
                          <span>Redesigned</span>
                          <button
                            onClick={() => {
                              setEditingId(p.changeId);
                              setEditDraft(displayProposed);
                            }}
                            className="text-sm font-semibold normal-case hover:underline"
                          >
                            Edit
                          </button>
                        </div>
                        {editingId === p.changeId ? (
                          <div className="space-y-2.5">
                            <textarea
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              className="w-full rounded-xl border border-zinc-200 bg-white p-3.5 text-base leading-relaxed text-zinc-900 focus:border-zinc-400 focus:outline-none"
                            />
                            <button
                              onClick={() => {
                                store.updateProposalStatus(p.changeId, 'edited', editDraft);
                                setEditingId(null);
                              }}
                              className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <p className="text-base leading-relaxed text-zinc-900">
                            {displayProposed}
                          </p>
                        )}
                      </div>
                    </div>
                  </SurfaceCard>
                );
              })}
            </div>
          </div>
        )}

        {/* STAGE 4: EXPORT */}
        {store.activeTab === 'preview' && (
          <div key="stage-preview" className={`${stageAnimClass} space-y-5`}>
            <SurfaceCard className="no-print p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight text-zinc-900">
                    Export Ready
                  </h2>
                  <p className="mt-0.5 text-sm text-zinc-500">
                    {store.appliedPatchCount} update(s) applied cleanly to your document.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <SegmentedControl
                    items={[
                      { id: 'redesigned', label: 'Redesigned' },
                      { id: 'original', label: 'Original' },
                    ]}
                    value={previewOriginal ? 'original' : 'redesigned'}
                    onChange={(v) => setPreviewOriginal(v === 'original')}
                  />
                  <button
                    onClick={() => void handleDownloadDocx()}
                    className="rounded-full border border-zinc-200 bg-white px-6 py-3 text-base font-medium text-zinc-900 transition hover:bg-zinc-100 active:scale-[0.98]"
                  >
                    Download DOCX
                  </button>
                  <button
                    onClick={async () => {
                      setPreviewOriginal(false);
                      const buf =
                        store.modifiedBuffer ?? (await buildModifiedDocx()) ?? store.originalBuffer;
                      if (buf) {
                        const { exportDocxAsExactPdf } = await import('./utils/exportPdf');
                        await exportDocxAsExactPdf(buf);
                      }
                    }}
                    className="rounded-full bg-zinc-900 px-6 py-3 text-base font-semibold text-white transition-all duration-200 hover:bg-zinc-800 active:scale-[0.98]"
                  >
                    Export Exact PDF
                  </button>
                </div>
              </div>
            </SurfaceCard>

            <Suspense
              fallback={
                <SurfaceCard className="p-12 text-center text-base text-zinc-500">
                  Loading document preview...
                </SurfaceCard>
              }
            >
              <DocxPreviewPane
                key={previewOriginal ? 'original' : 'redesigned'}
                buffer={
                  previewOriginal
                    ? store.originalBuffer
                    : (store.modifiedBuffer ?? store.originalBuffer)
                }
                label={
                  previewOriginal
                    ? `${store.fileName ?? 'resume.docx'} — Original`
                    : `${store.fileName ?? 'resume.docx'} — Redesigned`
                }
              />
            </Suspense>
          </div>
        )}
      </main>
    </div>
  );
}
