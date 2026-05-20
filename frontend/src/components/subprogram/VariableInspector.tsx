/**
 * VariableInspector.tsx
 * =====================
 * Displays local, global, and constant variables for the selected subprogram,
 * including Ada type constraints (min/max ranges, boolean values, etc.).
 *
 * Data comes from the enriched /subprograms endpoint (via useSubprogramStore).
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { EnrichedSubprogram, EnrichedVariable, TypeConstraint } from '../../utils/apiClient';

// ── Type label helper ─────────────────────────────────────────────────────────

function typeRangeLabel(c: TypeConstraint): string {
  if (c.kind === 'integer' && c.min !== undefined && c.max !== undefined) {
    return `${c.min} .. ${c.max}`;
  }
  if (c.kind === 'float') return 'float';
  if (c.kind === 'boolean') return 'True | False';
  if (c.kind === 'character') return 'character';
  if (c.kind === 'string') return 'string';
  return '';
}

// ── Case badge ────────────────────────────────────────────────────────────────

function CaseBadge({ type }: { type: string }) {
  const tl = type.toLowerCase();
  if (type === type.toUpperCase() && type !== tl) {
    return (
      <span
        className="text-[8px] font-mono px-1 rounded"
        style={{ background: 'rgba(251,146,60,0.15)', color: '#fb923c' }}
      >
        CAPS
      </span>
    );
  }
  if (type === tl) {
    return (
      <span
        className="text-[8px] font-mono px-1 rounded"
        style={{ background: 'rgba(74,222,128,0.1)', color: '#4ade80' }}
      >
        lower
      </span>
    );
  }
  return (
    <span
      className="text-[8px] font-mono px-1 rounded"
      style={{ background: 'rgba(161,161,170,0.1)', color: '#71717a' }}
    >
      orig
    </span>
  );
}

// ── Scope pill ────────────────────────────────────────────────────────────────

function ScopePill({ scope }: { scope: EnrichedVariable['scope'] }) {
  const styles: Record<string, { bg: string; color: string }> = {
    local:    { bg: 'rgba(250,204,21,0.1)',  color: '#facc15' },
    global:   { bg: 'rgba(248,113,113,0.1)', color: '#f87171' },
    constant: { bg: 'rgba(74,222,128,0.1)',  color: '#4ade80' },
  };
  const s = styles[scope] ?? styles.local;
  return (
    <span
      className="text-[8px] font-mono px-1.5 py-0.5 rounded-full flex-shrink-0"
      style={{ background: s.bg, color: s.color }}
    >
      {scope}
    </span>
  );
}

// ── Variable row ──────────────────────────────────────────────────────────────

const VarRow: React.FC<{ variable: EnrichedVariable }> = ({ variable }) => {
  const rangeLabel = typeRangeLabel(variable.constraint);

  return (
    <div
      className="flex items-center gap-2 px-3 py-1.5 border-b text-xs font-mono"
      style={{ borderColor: 'var(--border-default)' }}
    >
      {/* Name */}
      <span className="text-zinc-200 font-medium w-24 flex-shrink-0 truncate" title={variable.name}>
        {variable.name}
      </span>

      {/* Type + case badge */}
      <span className="flex items-center gap-1 flex-1 min-w-0">
        <span className="text-amber-300 truncate" title={variable.type}>
          {variable.type}
        </span>
        <CaseBadge type={variable.type} />
      </span>

      {/* Range label */}
      {rangeLabel && (
        <span className="text-[10px] text-zinc-600 flex-shrink-0 hidden sm:block">
          {rangeLabel}
        </span>
      )}

      {/* Scope */}
      <ScopePill scope={variable.scope} />
    </div>
  );
};

// ── Collapsible section ───────────────────────────────────────────────────────

const VarSection: React.FC<{
  label: string;
  count: number;
  color: string;
  children: React.ReactNode;
}> = ({ label, count, color, children }) => {
  const [open, setOpen] = useState(true);

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-1.5 transition-colors"
        style={{ borderBottom: '1px solid var(--border-default)' }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.03)'; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
      >
        {open
          ? <ChevronDown size={10} style={{ color: '#52525b' }} />
          : <ChevronRight size={10} style={{ color: '#52525b' }} />
        }
        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: color }} />
        <span className="text-[9px] font-mono uppercase tracking-widest flex-1 text-left" style={{ color: '#71717a' }}>
          {label}
        </span>
        <span
          className="text-[9px] font-mono px-1 rounded"
          style={{ background: '#1c1c1c', color: '#52525b' }}
        >
          {count}
        </span>
      </button>
      {open && children}
    </div>
  );
};

// ── Main component ────────────────────────────────────────────────────────────

interface VariableInspectorProps {
  /** Enriched subprogram data from the backend /subprograms endpoint */
  subprogram: EnrichedSubprogram | null;
}

export const VariableInspector: React.FC<VariableInspectorProps> = ({ subprogram }) => {
  if (!subprogram) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-8">
        <p className="text-xs font-mono" style={{ color: '#3f3f46' }}>No subprogram selected</p>
        <p className="text-[10px] font-mono" style={{ color: '#27272a' }}>
          Select a subprogram to inspect its variables
        </p>
      </div>
    );
  }

  const locals    = subprogram.variables.filter((v) => v.scope === 'local');
  const globals   = subprogram.variables.filter((v) => v.scope === 'global');
  const constants = subprogram.variables.filter((v) => v.scope === 'constant');
  const total     = subprogram.variables.length;

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: '#0a0a0a' }}>
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-2 flex-shrink-0"
        style={{ borderBottom: '1px solid #1c1c1c' }}
      >
        <span className="text-[10px] font-mono font-bold uppercase tracking-widest" style={{ color: '#facc15' }}>
          Variables
        </span>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-zinc-500 truncate max-w-[120px]" title={subprogram.name}>
            {subprogram.name}
          </span>
          <span
            className="text-[9px] font-mono px-1.5 py-0.5 rounded"
            style={{ background: '#1c1c1c', color: '#71717a' }}
          >
            {total}
          </span>
        </div>
      </div>

      {/* Subprogram meta */}
      <div
        className="px-3 py-1.5 flex items-center gap-3 flex-shrink-0 text-[10px] font-mono"
        style={{ borderBottom: '1px solid #1c1c1c', color: '#52525b' }}
      >
        <span>{subprogram.file_name}</span>
        {subprogram.start_line != null && (
          <span>L{subprogram.start_line}–{subprogram.end_line}</span>
        )}
        {subprogram.complexity != null && (
          <span>complexity {subprogram.complexity}</span>
        )}
        {subprogram.is_dead && (
          <span
            className="px-1.5 py-0.5 rounded text-[8px]"
            style={{ background: 'rgba(248,113,113,0.15)', color: '#f87171' }}
          >
            dead code
          </span>
        )}
      </div>

      {/* Variable sections */}
      <div className="flex-1 overflow-y-auto">
        {total === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-8">
            <p className="text-xs font-mono" style={{ color: '#3f3f46' }}>No variables detected</p>
            <p className="text-[10px] font-mono" style={{ color: '#27272a' }}>
              Run path-based analysis to inspect variables
            </p>
          </div>
        ) : (
          <>
            {locals.length > 0 && (
              <VarSection label="Local" count={locals.length} color="#facc15">
                {locals.map((v) => <VarRow key={`${v.scope}-${v.name}`} variable={v} />)}
              </VarSection>
            )}
            {globals.length > 0 && (
              <VarSection label="Global" count={globals.length} color="#f87171">
                {globals.map((v) => <VarRow key={`${v.scope}-${v.name}`} variable={v} />)}
              </VarSection>
            )}
            {constants.length > 0 && (
              <VarSection label="Constants" count={constants.length} color="#4ade80">
                {constants.map((v) => <VarRow key={`${v.scope}-${v.name}`} variable={v} />)}
              </VarSection>
            )}
          </>
        )}
      </div>
    </div>
  );
};
