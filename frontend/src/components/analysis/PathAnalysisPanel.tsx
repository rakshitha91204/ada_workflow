/**
 * PathAnalysisPanel.tsx
 * =====================
 * Panel that lets users enter a server-side filesystem path and trigger
 * path-based analysis via POST /api/analyze-path.
 *
 * After analysis, shows the enriched subprogram list with:
 * - Status dots (pass/fail/none based on test history)
 * - Dead-code badges
 * - Complexity info
 * - Click to select for LiveTestRunner / VariableInspector
 *
 * Ported and integrated from ada_test_studio/frontend/src/App.jsx.
 */

import React, { useState } from 'react';
import { FolderOpen, RefreshCw, X, ChevronRight } from 'lucide-react';
import { useSessionStore } from '../../store/useSessionStore';
import { EnrichedSubprogram } from '../../utils/apiClient';
import { Button } from '../shared/Button';
import { Badge } from '../shared/Badge';

// ── Status dot ────────────────────────────────────────────────────────────────

function StatusDot({ status }: { status: 'pass' | 'fail' | 'none' }) {
  const colors = { pass: '#1D9E75', fail: '#E24B4A', none: '#52525b' };
  return (
    <span
      className="inline-block w-2 h-2 rounded-full flex-shrink-0"
      style={{ background: colors[status] }}
    />
  );
}

// ── Subprogram row ────────────────────────────────────────────────────────────

const SubprogramRow: React.FC<{
  subprogram: EnrichedSubprogram;
  isSelected: boolean;
  onSelect: () => void;
}> = ({ subprogram, isSelected, onSelect }) => (
  <div
    onClick={onSelect}
    className="flex items-center gap-2 px-3 py-2 cursor-pointer transition-all border-l-2"
    style={{
      background: isSelected ? 'rgba(250,204,21,0.08)' : 'transparent',
      borderLeftColor: isSelected ? '#facc15' : 'transparent',
    }}
    onMouseEnter={(e) => {
      if (!isSelected) (e.currentTarget as HTMLDivElement).style.background = 'rgba(255,255,255,0.03)';
    }}
    onMouseLeave={(e) => {
      if (!isSelected) (e.currentTarget as HTMLDivElement).style.background = 'transparent';
    }}
  >
    <StatusDot status="none" />
    <span
      className="flex-1 text-xs font-mono truncate"
      style={{ color: isSelected ? '#facc15' : '#e4e4e7' }}
    >
      {subprogram.name}
    </span>
    {subprogram.is_dead && (
      <Badge variant="danger">dead</Badge>
    )}
    {subprogram.complexity != null && (
      <span className="text-[9px] font-mono text-zinc-600 flex-shrink-0">
        cc:{subprogram.complexity}
      </span>
    )}
    <ChevronRight size={10} style={{ color: '#3f3f46', flexShrink: 0 }} />
  </div>
);

// ── Main component ────────────────────────────────────────────────────────────

export const PathAnalysisPanel: React.FC = () => {
  const {
    projectPath,
    enrichedSubprograms,
    selectedEnrichedSubprogram,
    analyzing,
    error,
    fileCount,
    analyzeProject,
    selectEnrichedSubprogram,
    clearSession,
  } = useSessionStore();

  const [inputPath, setInputPath] = useState(projectPath);

  const handleAnalyze = () => {
    if (!inputPath.trim() && !projectPath) return;
    analyzeProject(inputPath.trim());
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleAnalyze();
  };

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: '#0a0a0a' }}>
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-2 flex-shrink-0"
        style={{ borderBottom: '1px solid #1c1c1c' }}
      >
        <span className="text-[10px] font-mono font-bold uppercase tracking-widest" style={{ color: '#facc15' }}>
          Path Analysis
        </span>
        {enrichedSubprograms.length > 0 && (
          <button
            onClick={clearSession}
            className="text-zinc-600 hover:text-zinc-400 transition-colors"
            title="Clear session"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {/* Path input */}
      <div className="px-3 py-2 flex flex-col gap-2 flex-shrink-0" style={{ borderBottom: '1px solid #1c1c1c' }}>
        <div className="flex items-center gap-2">
          <FolderOpen size={12} style={{ color: '#52525b', flexShrink: 0 }} />
          <input
            type="text"
            value={inputPath}
            onChange={(e) => setInputPath(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="/path/to/ada/project"
            className="flex-1 px-2 py-1.5 text-xs font-mono rounded border focus:outline-none focus:border-amber-500/50"
            style={{ background: '#141414', borderColor: '#2a2a2a', color: '#e4e4e7' }}
          />
        </div>
        <Button
          variant="primary"
          size="sm"
          icon={<RefreshCw size={11} />}
          loading={analyzing}
          onClick={handleAnalyze}
          className="w-full justify-center"
        >
          {analyzing ? 'Analyzing…' : 'Analyze'}
        </Button>
        <p className="text-[9px] font-mono text-zinc-700">
          Leave empty to use the backend's default test folder
        </p>
      </div>

      {/* Error */}
      {error && (
        <div
          className="mx-3 my-2 px-2.5 py-2 rounded text-[10px] font-mono"
          style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', color: '#f87171' }}
        >
          {error}
        </div>
      )}

      {/* Stats */}
      {enrichedSubprograms.length > 0 && (
        <div
          className="px-3 py-1.5 flex items-center gap-3 flex-shrink-0 text-[10px] font-mono text-zinc-600"
          style={{ borderBottom: '1px solid #1c1c1c' }}
        >
          <span>{fileCount} file{fileCount !== 1 ? 's' : ''}</span>
          <span>·</span>
          <span>{enrichedSubprograms.length} subprogram{enrichedSubprograms.length !== 1 ? 's' : ''}</span>
          {enrichedSubprograms.some((s) => s.is_dead) && (
            <>
              <span>·</span>
              <span style={{ color: '#f87171' }}>
                {enrichedSubprograms.filter((s) => s.is_dead).length} dead
              </span>
            </>
          )}
        </div>
      )}

      {/* Subprogram list */}
      <div className="flex-1 overflow-y-auto">
        {analyzing ? (
          <div className="flex flex-col items-center justify-center gap-3 py-10">
            <div
              className="w-5 h-5 rounded-full border-2 border-t-transparent spin"
              style={{ borderColor: '#facc15', borderTopColor: 'transparent' }}
            />
            <p className="text-xs font-mono" style={{ color: '#52525b' }}>Analyzing Ada files…</p>
          </div>
        ) : enrichedSubprograms.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10">
            <p className="text-xs font-mono" style={{ color: '#3f3f46' }}>No subprograms yet</p>
            <p className="text-[10px] font-mono" style={{ color: '#27272a' }}>
              Enter a path and click Analyze
            </p>
          </div>
        ) : (
          enrichedSubprograms.map((s) => (
            <SubprogramRow
              key={`${s.file}-${s.name}`}
              subprogram={s}
              isSelected={selectedEnrichedSubprogram?.name === s.name && selectedEnrichedSubprogram?.file === s.file}
              onSelect={() => selectEnrichedSubprogram(s.name)}
            />
          ))
        )}
      </div>
    </div>
  );
};
