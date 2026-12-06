import { create } from 'zustand';
import {
  clearEncryptedCredentials,
  type StoredBYOKCredentials,
} from '../utils/keyVault';
import type {
  ATSAudit,
  BYOKProvider,
  DocNode,
  JobRequirements,
  MatchMatrix,
  ProposedChange,
  ResumeProfile,
  RuntimeMode,
} from '@resume-alterer/shared-schemas';

export type ActiveTab = 'input' | 'match' | 'review' | 'preview';
export type BYOKStatus = 'idle' | 'verifying' | 'connected' | 'error';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AppState {
  activeTab: ActiveTab;
  isOnline: boolean;
  fileName: string | null;
  originalBuffer: Uint8Array | null;
  modifiedBuffer: Uint8Array | null;
  appliedPatchCount: number;
  nodes: DocNode[];
  parseWarnings: string[];
  jdText: string;

  runtimeMode: RuntimeMode;
  byokProvider: BYOKProvider;
  byokApiKey: string;
  byokModel: string; // Empty means Auto-discover from provider key
  byokAvailableModels: string[];
  byokCustomBaseUrl: string;
  byokStatus: BYOKStatus;
  byokMessage: string | null;
  showApiPanel: boolean;

  isProcessing: boolean;
  progressPct: number;
  statusMessage: string | null;
  errorMessage: string | null;

  profile: ResumeProfile | null;
  jd: JobRequirements | null;
  matchMatrix: MatchMatrix | null;
  proposals: ProposedChange[];
  atsAudit: ATSAudit | null;
  chatMessages: ChatMessage[];
  userInstructions: string[];

  setActiveTab: (tab: ActiveTab) => void;
  setOnline: (online: boolean) => void;
  setDocument: (fileName: string, buffer: Uint8Array, nodes: DocNode[], warnings: string[]) => void;
  clearDocument: () => void;
  setModifiedBuffer: (buffer: Uint8Array | null, appliedPatchCount?: number) => void;
  setJdText: (text: string) => void;
  setByokProvider: (provider: BYOKProvider) => void;
  setByokApiKey: (key: string) => void;
  setByokModel: (model: string) => void;
  setByokCustomBaseUrl: (url: string) => void;
  setByokConnection: (
    status: BYOKStatus,
    message?: string | null,
    resolvedModel?: string,
    availableModels?: string[]
  ) => void;
  setShowApiPanel: (show: boolean) => void;
  restoreEncryptedSession: (creds: StoredBYOKCredentials) => void;
  forgetSavedApiKey: () => void;
  setProcessing: (busy: boolean, message?: string | null, progressPct?: number) => void;
  setError: (err: string | null) => void;
  setPipelineResult: (result: {
    profile: ResumeProfile;
    jd: JobRequirements;
    matchMatrix: MatchMatrix;
    proposals: ProposedChange[];
    atsAudit: ATSAudit;
    assistantSummary?: string;
  }) => void;
  addUserInstruction: (instruction: string) => void;
  clearChat: () => void;
  updateProposalStatus: (changeId: string, status: ProposedChange['status'], editedText?: string) => void;
  toggleConcise: (changeId: string) => void;
  approveAllSafe: () => void;
  clearAllLocalData: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeTab: 'input',
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  fileName: null,
  originalBuffer: null,
  modifiedBuffer: null,
  appliedPatchCount: 0,
  nodes: [],
  parseWarnings: [],
  jdText: '',

  runtimeMode: 'deterministic-local',
  byokProvider: 'gemini',
  byokApiKey: '',
  byokModel: '',
  byokAvailableModels: [],
  byokCustomBaseUrl: '',
  byokStatus: 'idle',
  byokMessage: null,
  showApiPanel: true,

  isProcessing: false,
  progressPct: 0,
  statusMessage: null,
  errorMessage: null,

  profile: null,
  jd: null,
  matchMatrix: null,
  proposals: [],
  atsAudit: null,
  chatMessages: [],
  userInstructions: [],

  setActiveTab: (activeTab) => set({ activeTab }),
  setOnline: (isOnline) => set({ isOnline }),
  setDocument: (fileName, buffer, nodes, parseWarnings) =>
    set({
      fileName,
      originalBuffer: buffer,
      modifiedBuffer: null,
      appliedPatchCount: 0,
      nodes,
      parseWarnings,
      profile: null,
      matchMatrix: null,
      proposals: [],
      atsAudit: null,
      chatMessages: [],
      userInstructions: [],
      errorMessage: null,
    }),
  clearDocument: () =>
    set({
      fileName: null,
      originalBuffer: null,
      modifiedBuffer: null,
      appliedPatchCount: 0,
      nodes: [],
      parseWarnings: [],
      profile: null,
      matchMatrix: null,
      proposals: [],
      atsAudit: null,
      chatMessages: [],
      userInstructions: [],
      errorMessage: null,
      activeTab: 'input',
    }),
  setModifiedBuffer: (modifiedBuffer, appliedPatchCount = 0) =>
    set({ modifiedBuffer, appliedPatchCount }),
  setJdText: (jdText) => set({ jdText, modifiedBuffer: null }),
  setByokProvider: (byokProvider) =>
    set({
      byokProvider,
      byokModel: '',
      byokAvailableModels: [],
      byokStatus: 'idle',
      byokMessage: null,
      runtimeMode: 'deterministic-local',
      showApiPanel: true,
    }),
  setByokApiKey: (byokApiKey) => {
    set({
      byokApiKey,
      byokStatus: 'idle',
      byokMessage: null,
      runtimeMode: 'deterministic-local',
    });
  },
  setByokModel: (byokModel) =>
    set({ byokModel, byokStatus: 'idle', byokMessage: null }),
  setByokCustomBaseUrl: (byokCustomBaseUrl) =>
    set({ byokCustomBaseUrl, byokStatus: 'idle', byokMessage: null }),
  setByokConnection: (byokStatus, byokMessage = null, resolvedModel, availableModels) =>
    set((state) => ({
      byokStatus,
      byokMessage,
      byokModel: resolvedModel ?? state.byokModel,
      byokAvailableModels: availableModels ?? state.byokAvailableModels,
      runtimeMode: byokStatus === 'connected' ? 'byok-llm' : 'deterministic-local',
      showApiPanel: byokStatus === 'connected' ? false : true,
    })),
  setShowApiPanel: (showApiPanel) => set({ showApiPanel }),
  restoreEncryptedSession: (creds) =>
    set({
      byokProvider: creds.provider,
      byokApiKey: creds.apiKey,
      byokModel: creds.model,
      byokCustomBaseUrl: creds.customBaseUrl ?? '',
      byokAvailableModels: creds.availableModels ?? [],
      byokStatus: 'connected',
      byokMessage: `Auto-connected (${creds.model})`,
      runtimeMode: 'byok-llm',
      showApiPanel: false,
    }),
  forgetSavedApiKey: () => {
    void clearEncryptedCredentials();
    set({
      byokApiKey: '',
      byokModel: '',
      byokAvailableModels: [],
      byokCustomBaseUrl: '',
      byokStatus: 'idle',
      byokMessage: null,
      runtimeMode: 'deterministic-local',
      showApiPanel: true,
    });
  },
  setProcessing: (isProcessing, statusMessage = null, progressPct) =>
    set((state) => ({
      isProcessing,
      statusMessage,
      progressPct: isProcessing ? (progressPct ?? state.progressPct) : 0,
    })),
  setError: (errorMessage) => set({ errorMessage }),
  setPipelineResult: ({ profile, jd, matchMatrix, proposals, atsAudit, assistantSummary }) =>
    set((state) => ({
      profile,
      jd,
      matchMatrix,
      proposals,
      atsAudit,
      modifiedBuffer: null,
      errorMessage: null,
      chatMessages: assistantSummary
        ? [
            ...state.chatMessages.filter((m) => m.id !== 'latest-summary'),
            { id: `asst-${Date.now()}`, role: 'assistant', text: assistantSummary },
          ]
        : state.chatMessages,
    })),

  addUserInstruction: (instruction) =>
    set((state) => ({
      userInstructions: [...state.userInstructions, instruction],
      chatMessages: [
        ...state.chatMessages,
        { id: `usr-${Date.now()}`, role: 'user', text: instruction },
      ],
    })),

  clearChat: () => set({ chatMessages: [], userInstructions: [] }),

  updateProposalStatus: (changeId, status, editedText) =>
    set((state) => ({
      modifiedBuffer: null,
      proposals: state.proposals.map((p) =>
        p.changeId === changeId
          ? {
              ...p,
              status,
              proposedText: editedText !== undefined ? editedText : p.proposedText,
            }
          : p
      ),
    })),

  toggleConcise: (changeId) =>
    set((state) => ({
      modifiedBuffer: null,
      proposals: state.proposals.map((p) =>
        p.changeId === changeId ? { ...p, useConcise: !p.useConcise } : p
      ),
    })),

  approveAllSafe: () =>
    set((state) => ({
      modifiedBuffer: null,
      proposals: state.proposals.map((p) => {
        const hasBlockingError = p.flags.some((f) => f.severity === 'error');
        return hasBlockingError ? p : { ...p, status: 'approved' };
      }),
    })),

  clearAllLocalData: () => {
    void clearEncryptedCredentials();
    set({
      fileName: null,
      originalBuffer: null,
      modifiedBuffer: null,
      nodes: [],
      parseWarnings: [],
      jdText: '',
      byokApiKey: '',
      byokModel: '',
      byokAvailableModels: [],
      byokStatus: 'idle',
      byokMessage: null,
      showApiPanel: true,
      runtimeMode: 'deterministic-local',
      profile: null,
      jd: null,
      matchMatrix: null,
      proposals: [],
      atsAudit: null,
      chatMessages: [],
      userInstructions: [],
      errorMessage: null,
      statusMessage: null,
      activeTab: 'input',
    });
  },
}));
