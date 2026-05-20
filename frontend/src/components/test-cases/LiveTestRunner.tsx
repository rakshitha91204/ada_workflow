/**
 * LiveTestRunner.tsx
 * ==================
 * Backend-connected test runner that calls POST /api/test/run.
 * Provides type-validated test execution with real pass/fail results,
 * type constraint display on inputs, auto-fill, and session history.
 *
 * Ported and integrated from ada_test_studio/frontend/src/App.jsx.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Play, Wand2, Download, Trash2, RefreshCw } from 'lucide-react';
import {
  EnrichedSubprogram,
  EnrichedParam,
  TypeConstraint,
  TestRunResult,
  SessionTestResult,
  runTest,
  getTestResults,
  clearTestResults,
} from '../../utils/apiClient';
import { Button } from '../shared/Button';
import { Badge } from '../shared/Badge';
import { EmptyState } from '../shared/EmptyState';
import { showToast } from '../shared/Toast';

// ── Helpers ───────────────────────────────────────────────────────────────────

function typeDefault(type: string): string {
  const tl = (type || '').toLowerCase();
  if (tl.includes('bool'))      return 'False';
  if (tl.includes('float'))     return '0.0';
  if (tl.includes('character')) return "'A'";
  if (tl.includes('string'))    return '"Hello"';
  return '0';
}

function typeRangeLabel(c: TypeConstraint): string {
  if (c.kind === 'integer' && c.min !== undefined && c.max !== undefined) {
    return `${c.min} .. ${c.max}`;
  }
  if (c.kind === 'float')     return 'float';
  if (c.kind === 'boolean')   return 'True | False';
  if (c.kind === 'character') return "character 'X'";
  return '';
}

function autoFillValue(p: EnrichedParam): string {
  const c = p.constraint;
  if (c.kind === 'integer' && c.max !== undefined) {
    return String(Math.floor(Math.random() * Math.min(c.max, 255)));
  }
  if (c.kind === 'float')   return (Math.random() * 10).toFixed(2);
  if (c.kind === 'boolean') return Math.random() > 0.5 ? 'True' : 'False';
  return typeDefault(p.type);
}

// ── Status dot ────────────────────────────────────────────────────────────────

function StatusDot({ status }: { status: string }) {
  const colors: Record<string, string> = {
    pass:  '#1D9E75',
    fail:  '#E24B4A',
    error: '#BA7517',
    none:  '#52525b',
  };
  return (
    <span
      className="inline-block w-2 h-2 rounded-full flex-shrink-0"
      style={{ background: colors[status] ?? colors.none }}
    />
  );
}

// ── Input card ────────────────────────────────────────────────────────────────

interface InputCardProps {
  param: EnrichedParam;
  value: string;
  onChange: (v: string) => void;
  isOutput?: boolean;
}

const InputCard: React.FC<InputCardProps> = ({ param, value, onChange, isOutput }) => {
  const rangeLabel = typeRangeLabel(param.constraint);

  return (
    <div
      className="rounded-lg border p-3 flex flex-col gap-1.5"
      style={{
        background: isOutput ? 'rgba(74,222,128,0.04)' : 'var(--bg-elevated)',
        borderColor: isOutput ? 'rgba(74,222,128,0.2)' : 'var(--border-default)',
      }}
    >
      {/* Header */}
      <div className="flex items-center gap-2">
        <span
          className="text-[9px] font-mono px-1.5 py-0.5 rounded"
          style={{
            background: isOutput ? 'rgba(74,222,128,0.15)' : 'rgba(250,204,21,0.1)',
            color: isOutput ? '#4ade80' : '#facc15',
          }}
        >
          {param.dir}
        </span>
        <span className="text-xs font-mono font-semibold text-zinc-200">{param.name}</span>
      </div>

      {/* Type */}
      <div className="text-[10px] font-mono text-amber-300">{param.type}</div>

      {/* Range */}
      {rangeLabel && (
        <div className="text-[9px] font-mono text-zinc-600">{rangeLabel}</div>
      )}

      {/* Input */}
      {param.constraint.kind === 'boolean' ? (
        <select
          className="w-full px-2 py-1 text-xs font-mono rounded border focus:outline-none focus:border-amber-500/50"
          style={{ background: '#141414', borderColor: '#2a2a2a', color: '#e4e4e7' }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option>True</option>
          <option>False</option>
        </select>
      ) : (
        <input
          type={param.constraint.kind === 'integer' ? 'number' : 'text'}
          className="w-full px-2 py-1 text-xs font-mono rounded border focus:outline-none focus:border-amber-500/50"
          style={{ background: '#141414', borderColor: '#2a2a2a', color: '#e4e4e7' }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          min={param.constraint.min}
          max={param.constraint.max}
          placeholder={isOutput ? 'expected value' : typeDefault(param.type)}
        />
      )}
    </div>
  );
};

// ── Result box ────────────────────────────────────────────────────────────────

const ResultBox: React.FC<{
  result: TestRunResult;
  expected: Record<string, string>;
}> = ({ result, expected }) => {
  const isPass  = result.status === 'pass';
  const isError = result.status === 'error';

  return (
    <div
      className="rounded-lg border p-3 flex flex-col gap-2"
      style={{
        background: isPass
          ? 'rgba(29,158,117,0.06)'
          : isError
          ? 'rgba(186,117,23,0.06)'
          : 'rgba(226,75,74,0.06)',
        borderColor: isPass ? 'rgba(29,158,117,0.3)' : isError ? 'rgba(186,117,23,0.3)' : 'rgba(226,75,74,0.3)',
      }}
    >
      {/* Header */}
      <div className="flex items-center gap-2">
        <StatusDot status={result.status} />
        <span className="text-xs font-mono font-semibold" style={{ color: isPass ? '#4ade80' : isError ? '#fb923c' : '#f87171' }}>
          {result.message}
        </span>
        <span className="ml-auto text-[10px] font-mono text-zinc-600">{result.elapsed_ms}ms</span>
      </div>

      {/* Violations */}
      {result.violations && result.violations.length > 0 && (
        <ul className="flex flex-col gap-1">
          {result.violations.map((v, i) => (
            <li key={i} className="text-[10px] font-mono text-orange-300">
              {v.variable} ({v.type}): {v.error}
            </li>
          ))}
        </ul>
      )}

      {/* Actual vs expected */}
      {Object.keys(result.actual).length > 0 && (
        <div className="flex flex-col gap-1">
          {Object.entries(result.actual).map(([k, v]) => (
            <div key={k} className="flex items-center gap-2 text-[10px] font-mono">
              <span className="text-zinc-500 w-16 flex-shrink-0">{k}</span>
              <span className="text-zinc-400">expected:</span>
              <span className="text-green-300">{expected[k] ?? '?'}</span>
              <span className="text-zinc-400">actual:</span>
              <span style={{ color: v === expected[k] ? '#4ade80' : '#f87171' }}>{v}</span>
            </div>
          ))}
        </div>
      )}

      {/* Normalized types */}
      {result.normalized_types && Object.keys(result.normalized_types).length > 0 && (
        <div className="text-[9px] font-mono text-zinc-700">
          types: {JSON.stringify(result.normalized_types)}
        </div>
      )}
    </div>
  );
};

// ── History row ───────────────────────────────────────────────────────────────

const HistoryRow: React.FC<{ result: SessionTestResult }> = ({ result }) => (
  <div
    className="flex items-center gap-2 px-3 py-2 border-b text-[10px] font-mono"
    style={{ borderColor: 'var(--border-default)' }}
  >
    <StatusDot status={result.status} />
    <span className="text-zinc-500 w-12 flex-shrink-0">{result.id}</span>
    <span className="text-zinc-400 flex-shrink-0">{result.timestamp}</span>
    <span
      className="flex-shrink-0"
      style={{ color: result.status === 'pass' ? '#4ade80' : result.status === 'error' ? '#fb923c' : '#f87171' }}
    >
      {result.status}
    </span>
    <span className="text-zinc-700 truncate flex-1">{JSON.stringify(result.inputs)}</span>
  </div>
);

// ── Main component ────────────────────────────────────────────────────────────

interface LiveTestRunnerProps {
  /** Enriched subprogram from the backend /subprograms endpoint */
  subprogram: EnrichedSubprogram | null;
}

type ActiveTab = 'inputs' | 'variables' | 'history';

export const LiveTestRunner: React.FC<LiveTestRunnerProps> = ({ subprogram }) => {
  const [inputs,     setInputs]     = useState<Record<string, string>>({});
  const [expected,   setExpected]   = useState<Record<string, string>>({});
  const [running,    setRunning]    = useState(false);
  const [lastResult, setLastResult] = useState<TestRunResult | null>(null);
  const [history,    setHistory]    = useState<SessionTestResult[]>([]);
  const [activeTab,  setActiveTab]  = useState<ActiveTab>('inputs');
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Reset inputs when subprogram changes
  useEffect(() => {
    if (!subprogram) return;
    const initInputs: Record<string, string> = {};
    subprogram.params
      .filter((p) => p.dir === 'in' || p.dir === 'in out')
      .forEach((p) => { initInputs[p.name] = typeDefault(p.type); });
    setInputs(initInputs);

    const initExpected: Record<string, string> = {};
    subprogram.params
      .filter((p) => p.dir === 'out' || p.dir === 'in out')
      .forEach((p) => { initExpected[p.name] = typeDefault(p.type); });
    setExpected(initExpected);

    setLastResult(null);
    setActiveTab('inputs');
  }, [subprogram?.name, subprogram?.file]);

  // Load history when tab switches to history
  const loadHistory = useCallback(async () => {
    if (!subprogram) return;
    setLoadingHistory(true);
    try {
      const results = await getTestResults(subprogram.name);
      setHistory(results);
    } catch {
      // silently ignore — backend may not be running
    } finally {
      setLoadingHistory(false);
    }
  }, [subprogram?.name]);

  useEffect(() => {
    if (activeTab === 'history') {
      loadHistory();
    }
  }, [activeTab, loadHistory]);

  const handleAutoFill = () => {
    if (!subprogram) return;
    const next: Record<string, string> = {};
    subprogram.params
      .filter((p) => p.dir === 'in' || p.dir === 'in out')
      .forEach((p) => { next[p.name] = autoFillValue(p); });
    setInputs(next);
  };

  const handleRun = async () => {
    if (!subprogram || running) return;
    setRunning(true);
    try {
      const result = await runTest(subprogram.name, inputs, expected);
      setLastResult(result);
      showToast(
        result.status === 'pass' ? 'Test passed ✓' : result.status === 'error' ? 'Type violation' : 'Test failed',
        result.status === 'pass' ? 'success' : 'error'
      );
    } catch (err) {
      showToast('Backend not reachable — check server', 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleClearHistory = async () => {
    await clearTestResults();
    setHistory([]);
    showToast('Test history cleared', 'success');
  };

  const handleExportInputs = () => {
    if (!subprogram) return;
    const blob = new Blob([JSON.stringify(inputs, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${subprogram.name}_inputs.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (!subprogram) {
    return (
      <EmptyState
        icon={<Play size={24} />}
        heading="No subprogram selected"
        subtext="Select a subprogram from the Outline panel to run live tests."
      />
    );
  }

  const inParams  = subprogram.params.filter((p) => p.dir === 'in' || p.dir === 'in out');
  const outParams = subprogram.params.filter((p) => p.dir === 'out' || p.dir === 'in out');
  const prevResults = history.filter((r) => r.subprogram === subprogram.name);

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-base)' }}>
      {/* Subprogram header */}
      <div
        className="px-3 py-2 border-b flex-shrink-0"
        style={{ borderColor: 'var(--border-default)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-semibold text-amber-400">{subprogram.name}</span>
          {subprogram.is_dead && (
            <Badge variant="danger">dead code</Badge>
          )}
          {subprogram.complexity != null && (
            <span className="text-[10px] font-mono text-zinc-600">
              complexity {subprogram.complexity}
            </span>
          )}
        </div>
        <div className="text-[10px] font-mono text-zinc-600 mt-0.5">
          {subprogram.file_name}
          {subprogram.start_line != null && ` · L${subprogram.start_line}–${subprogram.end_line}`}
        </div>
      </div>

      {/* Tabs */}
      <div
        className="flex border-b flex-shrink-0"
        style={{ borderColor: 'var(--border-default)' }}
      >
        {(['inputs', 'variables', 'history'] as ActiveTab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className="flex-1 py-2 text-[10px] font-mono uppercase tracking-wider transition-all border-b-2"
            style={{
              color: activeTab === tab ? '#facc15' : '#52525b',
              borderBottomColor: activeTab === tab ? '#facc15' : 'transparent',
              background: 'transparent',
            }}
          >
            {tab}
            {tab === 'history' && prevResults.length > 0 && (
              <span className="ml-1 text-[9px] opacity-70">({prevResults.length})</span>
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">

        {/* ── INPUTS TAB ── */}
        {activeTab === 'inputs' && (
          <div className="p-3 flex flex-col gap-3">
            {inParams.length === 0 ? (
              <p className="text-xs font-mono text-zinc-600 py-4 text-center">
                No in parameters for this subprogram
              </p>
            ) : (
              <>
                <p className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
                  In parameters — set test values
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {inParams.map((p) => (
                    <InputCard
                      key={p.name}
                      param={p}
                      value={inputs[p.name] ?? typeDefault(p.type)}
                      onChange={(v) => setInputs((prev) => ({ ...prev, [p.name]: v }))}
                    />
                  ))}
                </div>
              </>
            )}

            {outParams.length > 0 && (
              <>
                <p className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
                  Expected output
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {outParams.map((p) => (
                    <InputCard
                      key={p.name}
                      param={p}
                      value={expected[p.name] ?? typeDefault(p.type)}
                      onChange={(v) => setExpected((prev) => ({ ...prev, [p.name]: v }))}
                      isOutput
                    />
                  ))}
                </div>
              </>
            )}

            {/* Action buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="primary"
                size="sm"
                icon={<Play size={11} />}
                loading={running}
                onClick={handleRun}
              >
                {running ? 'Running…' : 'Run Test'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Wand2 size={11} />}
                onClick={handleAutoFill}
              >
                Auto-fill
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Download size={11} />}
                onClick={handleExportInputs}
              >
                Export inputs
              </Button>
            </div>

            {/* Result */}
            {lastResult && (
              <ResultBox result={lastResult} expected={expected} />
            )}
          </div>
        )}

        {/* ── VARIABLES TAB ── */}
        {activeTab === 'variables' && (
          <div className="p-3 flex flex-col gap-2">
            {subprogram.variables.length === 0 ? (
              <p className="text-xs font-mono text-zinc-600 py-4 text-center">
                No variables detected — run path-based analysis to inspect variables
              </p>
            ) : (
              <>
                <p className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
                  Variables ({subprogram.variables.length})
                </p>
                {subprogram.variables.map((v) => (
                  <div
                    key={`${v.scope}-${v.name}`}
                    className="flex items-center gap-2 px-3 py-2 rounded border text-xs font-mono"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}
                  >
                    <span className="text-zinc-200 font-medium w-20 flex-shrink-0 truncate">{v.name}</span>
                    <span className="text-amber-300 flex-1 truncate">{v.type}</span>
                    <span
                      className="text-[8px] px-1.5 py-0.5 rounded-full flex-shrink-0"
                      style={{
                        background: v.scope === 'local' ? 'rgba(250,204,21,0.1)' : v.scope === 'global' ? 'rgba(248,113,113,0.1)' : 'rgba(74,222,128,0.1)',
                        color: v.scope === 'local' ? '#facc15' : v.scope === 'global' ? '#f87171' : '#4ade80',
                      }}
                    >
                      {v.scope}
                    </span>
                    {v.constraint.kind === 'integer' && v.constraint.min !== undefined && (
                      <span className="text-[9px] text-zinc-600 flex-shrink-0">
                        {v.constraint.min}..{v.constraint.max}
                      </span>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* ── HISTORY TAB ── */}
        {activeTab === 'history' && (
          <div className="flex flex-col h-full">
            <div
              className="flex items-center justify-between px-3 py-2 border-b flex-shrink-0"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <span className="text-[10px] font-mono text-zinc-500">
                {prevResults.length} result{prevResults.length !== 1 ? 's' : ''}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" icon={<RefreshCw size={10} />} onClick={loadHistory} loading={loadingHistory}>
                  Refresh
                </Button>
                <Button variant="ghost" size="sm" icon={<Trash2 size={10} />} onClick={handleClearHistory}>
                  Clear
                </Button>
              </div>
            </div>
            {loadingHistory ? (
              <div className="flex items-center justify-center py-8">
                <div className="w-4 h-4 rounded-full border-2 border-t-transparent spin" style={{ borderColor: '#facc15', borderTopColor: 'transparent' }} />
              </div>
            ) : prevResults.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8">
                <p className="text-xs font-mono text-zinc-600">No test history yet</p>
                <p className="text-[10px] font-mono text-zinc-700">Run a test to see results here</p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto">
                {[...prevResults].reverse().map((r) => (
                  <HistoryRow key={r.id} result={r} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
