import { useState } from 'react';
import { ArrowUp } from 'lucide-react';
import type { ChatMessage } from '../store/useAppStore';
import { SurfaceCard } from './ui';

interface TailoringChatBoxProps {
  messages: ChatMessage[];
  isProcessing: boolean;
  onSendInstruction: (text: string) => void;
  onClearChat: () => void;
}

const QUICK_PROMPTS = [
  'Tailor Skills & Summary for this JD',
  'Tighten bullets to fit 1 page',
  'Highlight architecture & measurable impact',
];

export function TailoringChatBox({
  messages,
  isProcessing,
  onSendInstruction,
  onClearChat,
}: TailoringChatBoxProps) {
  const [draft, setDraft] = useState('');

  function submit(text: string) {
    const clean = text.trim();
    if (!clean || isProcessing) return;
    onSendInstruction(clean);
    setDraft('');
  }

  return (
    <SurfaceCard className="p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xl font-semibold tracking-tight text-zinc-900">
            Redesign Studio Prompt
          </h3>
          <p className="mt-0.5 text-sm text-zinc-500">
            Direct the AI to adjust skills, tone, or specific sections for this role.
          </p>
        </div>
        {messages.length > 0 && (
          <button
            onClick={onClearChat}
            className="rounded-full border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100 active:scale-[0.97]"
          >
            Reset
          </button>
        )}
      </div>

      {messages.length > 0 && (
        <div className="mb-4 max-h-56 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-200/70 bg-zinc-50/60 p-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl px-4 py-3 text-base leading-relaxed ${
                m.role === 'user'
                  ? 'ml-12 bg-zinc-900 text-white'
                  : 'mr-12 border border-zinc-200/80 bg-white text-zinc-800'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            disabled={isProcessing}
            onClick={() => submit(q)}
            className="rounded-full border border-zinc-200 bg-zinc-50 px-4 py-2 text-sm font-medium text-zinc-700 transition-all duration-200 hover:border-zinc-300 hover:bg-zinc-100 active:scale-[0.97] disabled:opacity-40"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
        className="flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50/70 p-2 pl-5 transition-colors focus-within:border-zinc-400 focus-within:bg-white"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Tell the AI what to change (e.g. 'Add React & Docker to Skills')..."
          className="flex-1 bg-transparent text-base text-zinc-900 placeholder-zinc-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim() || isProcessing}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white transition-all duration-200 hover:bg-zinc-800 active:scale-95 disabled:opacity-30"
          aria-label="Apply instruction"
        >
          <ArrowUp className="h-4 w-4 stroke-[2]" />
        </button>
      </form>
    </SurfaceCard>
  );
}
