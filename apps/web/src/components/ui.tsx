import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';

export function SurfaceCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-zinc-200/80 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03),0_12px_32px_-10px_rgba(0,0,0,0.05)] transition-all duration-300 ${className}`}
    >
      {children}
    </section>
  );
}

export function StatusDotPill({
  tone = 'neutral',
  children,
  onClick,
  title,
}: {
  tone?: 'success' | 'warning' | 'error' | 'info' | 'neutral';
  children: ReactNode;
  onClick?: () => void;
  title?: string;
}) {
  const styles: Record<string, { wrap: string; dot: string }> = {
    success: {
      wrap: 'border-emerald-200/80 bg-emerald-50/80 text-emerald-800',
      dot: 'bg-emerald-500',
    },
    warning: {
      wrap: 'border-amber-200/80 bg-amber-50/80 text-amber-800',
      dot: 'bg-amber-500',
    },
    error: {
      wrap: 'border-rose-200/80 bg-rose-50/80 text-rose-800',
      dot: 'bg-rose-500',
    },
    info: {
      wrap: 'border-blue-200/80 bg-blue-50/80 text-blue-700',
      dot: 'bg-blue-600',
    },
    neutral: {
      wrap: 'border-zinc-200 bg-zinc-100/80 text-zinc-700',
      dot: 'bg-zinc-400',
    },
  };
  const s = styles[tone];
  const base = `inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium tracking-tight transition-all duration-200 ${s.wrap}`;

  if (onClick) {
    return (
      <button onClick={onClick} title={title} className={`${base} hover:brightness-95 active:scale-[0.98]`}>
        <span className={`h-2 w-2 rounded-full ${s.dot}`} />
        {children}
      </button>
    );
  }
  return (
    <span title={title} className={base}>
      <span className={`h-2 w-2 rounded-full ${s.dot}`} />
      {children}
    </span>
  );
}

export function SegmentedControl<T extends string>({
  items,
  value,
  onChange,
}: {
  items: Array<{ id: T; label: string; badge?: string | number; disabled?: boolean }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-full border border-zinc-200/80 bg-zinc-100/90 p-1">
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium tracking-tight transition-all duration-200 active:scale-[0.97] ${
              active
                ? 'bg-zinc-900 text-white shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900 disabled:opacity-35 disabled:hover:text-zinc-600'
            }`}
          >
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-zinc-200/80 text-zinc-700'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function ScoreRing({
  score,
  projectedScore,
}: {
  score: number;
  projectedScore: number;
}) {
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const clampedProj = Math.max(clamped, Math.min(100, projectedScore));
  const dashOffset = circumference - (clamped / 100) * circumference;
  const projOffset = circumference - (clampedProj / 100) * circumference;
  const delta = clampedProj - clamped;

  return (
    <div className="flex items-center gap-6">
      <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
        <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="#F4F4F5"
            strokeWidth="9"
          />
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="#DBEAFE"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={projOffset}
            className="transition-all duration-700 ease-out"
          />
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="#18181B"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-semibold tracking-tight tabular-nums text-zinc-900">
            {clamped}
          </span>
          <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            ATS Score
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-base font-medium text-zinc-600">Projected After Redesign</div>
        <div className="flex items-baseline gap-2.5">
          <span className="text-4xl font-semibold tracking-tight tabular-nums text-zinc-900">
            {clampedProj}
          </span>
          {delta > 0 && (
            <span className="rounded-full bg-emerald-50 px-3 py-0.5 text-sm font-semibold tabular-nums text-emerald-700">
              +{delta} pts
            </span>
          )}
        </div>
        <div className="text-sm text-zinc-500">
          Weighted across 6 ATS pillars
        </div>
      </div>
    </div>
  );
}

export function PillarMeter({
  label,
  score,
  weightPct,
  summary,
}: {
  label: string;
  score: number;
  weightPct: number;
  summary: string;
}) {
  const tone =
    score >= 75 ? 'bg-emerald-600' : score >= 45 ? 'bg-blue-600' : 'bg-amber-500';
  return (
    <div className="rounded-xl border border-zinc-200/70 bg-zinc-50/70 p-4 transition-colors hover:bg-zinc-50">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold tracking-tight text-zinc-900">{label}</span>
        <span className="text-sm font-semibold tabular-nums text-zinc-900">
          {score}
          <span className="ml-0.5 font-normal text-zinc-500">/{weightPct}%</span>
        </span>
      </div>
      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-zinc-200/80">
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${tone}`}
          style={{ width: `${Math.max(4, score)}%` }}
        />
      </div>
      <p className="mt-2.5 text-sm leading-relaxed text-zinc-600">{summary}</p>
    </div>
  );
}

export function BatteryAnalyzeButton({
  isProcessing,
  progress,
  statusMessage,
  onClick,
}: {
  isProcessing: boolean;
  progress: number;
  statusMessage: string | null;
  onClick: () => void;
}) {
  const [displayPct, setDisplayPct] = useState(0);

  useEffect(() => {
    if (!isProcessing) {
      setDisplayPct(0);
      return;
    }

    setDisplayPct((prev) => Math.max(prev, Math.max(8, progress)));

    const timer = window.setInterval(() => {
      setDisplayPct((prev) => {
        const ceiling =
          progress >= 100
            ? 100
            : progress >= 88
              ? 97
              : progress >= 58
                ? 84
                : progress >= 30
                  ? 54
                  : 28;
        const base = Math.max(prev, progress);
        if (base >= ceiling) return base;
        return Math.min(ceiling, base + 0.8);
      });
    }, 150);

    return () => window.clearInterval(timer);
  }, [isProcessing, progress]);

  const pct = Math.min(100, Math.max(6, Math.round(displayPct)));

  return (
    <button
      type="button"
      disabled={isProcessing}
      onClick={onClick}
      aria-label={isProcessing ? (statusMessage ?? `Analyzing ${pct}%`) : 'Analyze Resume'}
      className="relative inline-grid place-items-center overflow-hidden rounded-full bg-zinc-900 px-8 py-3.5 text-base font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-zinc-800 active:scale-[0.98] disabled:cursor-wait"
    >
      {/* Liquid wave fill animation clipped inside the exact button pill */}
      {isProcessing && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-400 transition-[width] duration-300 ease-out"
          style={{ width: `${pct}%` }}
        >
          <span className="animate-battery-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          <svg
            viewBox="0 0 24 120"
            preserveAspectRatio="none"
            className="animate-battery-wave-slow pointer-events-none absolute -right-2.5 top-0 h-[200%] w-5 text-emerald-300/45"
          >
            <path
              fill="currentColor"
              d="M0,0 L12,0 Q22,15 12,30 T12,60 T12,90 T12,120 L0,120 Z"
            />
          </svg>
          <svg
            viewBox="0 0 24 120"
            preserveAspectRatio="none"
            className="animate-battery-wave pointer-events-none absolute -right-2 top-0 h-[200%] w-4 text-teal-400"
          >
            <path
              fill="currentColor"
              d="M0,0 L10,0 Q20,15 10,30 T10,60 T10,90 T10,120 L0,120 Z"
            />
          </svg>
        </span>
      )}

      {/* Idle label locks the exact button dimensions so it never grows or shifts */}
      <span
        className={`relative z-10 col-start-1 row-start-1 inline-flex items-center gap-2.5 ${
          isProcessing ? 'invisible' : ''
        }`}
      >
        <span>Analyze Resume</span>
        <ArrowRight className="h-4 w-4" />
      </span>

      {/* Active progress label centered in the exact same footprint */}
      {isProcessing && (
        <span className="relative z-10 col-start-1 row-start-1 inline-flex items-center justify-center gap-2 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
          <span>Analyzing</span>
          <span>{pct}%</span>
        </span>
      )}
    </button>
  );
}
