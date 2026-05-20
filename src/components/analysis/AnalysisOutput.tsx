import React, { useState } from 'react';
import {
  AlertTriangle, Code2, BarChart2, ChevronRight, ChevronDown, Clock,
  Bug, Zap, Shield, RefreshCw, Activity, Database,
} from 'lucide-react';
import { useSubprogramStore } from '../../store/useSubprogramStore';
import { useParseStore } from '../../store/useParseStore';
import { useFileStore } from '../../store/useFileStore';
import { useEditorStore } from '../../store/useEditorStore';
import { mockDiagnostics } from '../../mocks/mockDiagnostics';
import { format } from 'date-fns';
import { VariablesForFile } from '../../utils/adaAnalyzer';

interface AnalysisOutputProps {
  compact?: boolean;
}

const complexityColor = (score: number) => {
  if (score <= 2) return { bar: '#22c55e', text: 'text-green-400', label: 'Low' };
  if (score <= 5) return { bar: '#f59e0b', text: 'text-amber-400', label: 'Med' };
  return { bar: '#ef4444', text: 'text-red-400', label: 'High' };
};

// ── Collapsible card wrapper ──────────────────────────────────────────────────
const CollapsibleCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  badge?: string | number;
  badgeColor?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ icon, title, badge, badgeColor = 'text-zinc-600', defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div
      className="rounded-xl border overflow-hidden"
      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 p-4 text-left transition-colors hover:bg-zinc-800/30"
      >
        {icon}
        <span className="text-xs font-mono font-semibold text-zinc-300 flex-1">{title}</span>
        {badge !== undefined && (
          <span className={`text-[10px] font-mono mr-2 ${badgeColor}`}>{badge}</span>
        )}
        {open
          ? <ChevronDown size={12} className="text-zinc-600 flex-shrink-0" />
          : <ChevronRight size={12} className="text-zinc-600 flex-shrink-0" />
        }
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
};

// ── Variables section — the main new feature ──────────────────────────────────
const VariablesSection: React.FC<{
  variablesInfo: Record<string, VariablesForFile>;
  filePaths: string[];
}> = ({ variablesInfo, filePaths }) => {
  const [expandedSubp, setExpandedSubp] = useState<string | null>(null);

  // Flatten all subprograms across all files
  const allSubprograms: Array<{
    subpName: string;
    filePath: string;
    locals: Record<string, { type: string }>;
    globals: Record<string, { type: string }>;
    constants: Record<string, { type: string }>;
  }> = [];

  for (const fp of filePaths) {
    const fileVars = variablesInfo[fp];
    if (!fileVars) continue;
    const allSubpNames = new Set([
      ...Object.keys(fileVars.local_variables ?? {}),
      ...Object.keys(fileVars.global_variables ?? {}),
      ...Object.keys(fileVars.global_constants ?? {}),
    ]);
    for (const subpName of allSubpNames) {
      const locals    = fileVars.local_variables?.[subpName]    ?? {};
      const globals   = fileVars.global_variables?.[subpName]   ?? {};
      const constants = fileVars.global_constants?.[subpName]   ?? {};
      const total = Object.keys(locals).length + Object.keys(globals).length + Object.keys(constants).length;
      if (total > 0) {
        allSubprograms.push({ subpName, filePath: fp, locals, globals, constants });
      }
    }
  }

  if (allSubprograms.length === 0) {
    return <p className="text-xs font-mono text-zinc-600">No variables detected</p>;
  }

  const totalLocals    = allSubprograms.reduce((a, s) => a + Object.keys(s.locals).length, 0);
  const totalGlobals   = allSubprograms.reduce((a, s) => a + Object.keys(s.globals).length, 0);
  const totalConstants = allSubprograms.reduce((a, s) => a + Object.keys(s.constants).length, 0);

  return (
    <div className="flex flex-col gap-2">
      {/* Summary row */}
      <div className="grid grid-cols-3 gap-2 mb-1">
        {[
          { label: 'Local',    value: totalLocals,    color: '#facc15' },
          { label: 'Global',   value: totalGlobals,   color: '#f87171' },
          { label: 'Constant', value: totalConstants, color: '#4ade80' },
        ].map((item) => (
          <div
            key={item.label}
            className="flex flex-col items-center py-2 rounded-lg"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #1c1c1c' }}
          >
            <span className="text-lg font-mono font-bold" style={{ color: item.color }}>{item.value}</span>
            <span className="text-[9px] font-mono text-zinc-600 uppercase tracking-wider">{item.label}</span>
          </div>
        ))}
      </div>

      {/* Per-subprogram expandable rows */}
      {allSubprograms.map(({ subpName, filePath, locals, globals, constants }) => {
        const isOpen = expandedSubp === `${filePath}::${subpName}`;
        const key = `${filePath}::${subpName}`;
        const localCount    = Object.keys(locals).length;
        const globalCount   = Object.keys(globals).length;
        const constantCount = Object.keys(constants).length;
        const total = localCount + globalCount + constantCount;

        return (
          <div
            key={key}
            className="rounded-lg border overflow-hidden"
            style={{ borderColor: 'var(--border-default)' }}
          >
            {/* Subprogram header — click to expand */}
            <button
              onClick={() => setExpandedSubp(isOpen ? null : key)}
              className="w-full flex items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-zinc-800/30"
              style={{ background: isOpen ? 'rgba(250,204,21,0.05)' : 'transparent' }}
            >
              {isOpen
                ? <ChevronDown size={10} className="text-zinc-500 flex-shrink-0" />
                : <ChevronRight size={10} className="text-zinc-500 flex-shrink-0" />
              }
              <span
                className="text-xs font-mono font-semibold flex-1 truncate"
                style={{ color: isOpen ? '#facc15' : '#e4e4e7' }}
              >
                {subpName}
              </span>
              {/* Mini badges */}
              <div className="flex items-center gap-1 flex-shrink-0">
                {localCount > 0 && (
                  <span className="text-[8px] font-mono px-1.5 py-0.5 rounded"
                    style={{ background: 'rgba(250,204,21,0.1)', color: '#facc15' }}>
                    {localCount}L
                  </span>
                )}
                {globalCount > 0 && (
                  <span className="text-[8px] font-mono px-1.5 py-0.5 rounded"
                    style={{ background: 'rgba(248,113,113,0.1)', color: '#f87171' }}>
                    {globalCount}G
                  </span>
                )}
                {constantCount > 0 && (
                  <span className="text-[8px] font-mono px-1.5 py-0.5 rounded"
                    style={{ background: 'rgba(74,222,128,0.1)', color: '#4ade80' }}>
                    {constantCount}C
                  </span>
                )}
                <span className="text-[9px] font-mono text-zinc-600 ml-1">{total}</span>
              </div>
            </button>

            {/* Expanded variable table */}
            {isOpen && (
              <div className="border-t" style={{ borderColor: 'var(--border-default)' }}>
                {/* Column header */}
                <div
                  className="grid grid-cols-3 px-3 py-1 text-[9px] font-mono uppercase tracking-wider"
                  style={{ background: 'rgba(255,255,255,0.02)', color: '#52525b' }}
                >
                  <span>Name</span>
                  <span>Type</span>
                  <span>Scope</span>
                </div>

                {/* Local variables */}
                {Object.entries(locals).map(([varName, info]) => (
                  <VarRow key={`local-${varName}`} name={varName} type={info.type} scope="local" />
                ))}

                {/* Global variables */}
                {Object.entries(globals).map(([varName, info]) => (
                  <VarRow key={`global-${varName}`} name={varName} type={info.type} scope="global" />
                ))}

                {/* Constants */}
                {Object.entries(constants).map(([varName, info]) => (
                  <VarRow key={`const-${varName}`} name={varName} type={info.type} scope="constant" />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ── Single variable row ───────────────────────────────────────────────────────
const VarRow: React.FC<{
  name: string;
  type: string;
  scope: 'local' | 'global' | 'constant';
}> = ({ name, type, scope }) => {
  const scopeStyle: Record<string, { bg: string; color: string }> = {
    local:    { bg: 'rgba(250,204,21,0.1)',  color: '#facc15' },
    global:   { bg: 'rgba(248,113,113,0.1)', color: '#f87171' },
    constant: { bg: 'rgba(74,222,128,0.1)',  color: '#4ade80' },
  };
  const s = scopeStyle[scope];

  return (
    <div
      className="grid grid-cols-3 px-3 py-1.5 border-t text-xs font-mono hover:bg-zinc-800/20 transition-colors"
      style={{ borderColor: 'rgba(255,255,255,0.04)' }}
    >
      <span className="text-zinc-200 truncate pr-2" title={name}>{name}</span>
      <span className="text-amber-300 truncate pr-2" title={type}>{type}</span>
      <span>
        <span
          className="text-[9px] px-1.5 py-0.5 rounded-full"
          style={{ background: s.bg, color: s.color }}
        >
          {scope}
        </span>
      </span>
    </div>
  );
};

// ── Main component ────────────────────────────────────────────────────────────
export const AnalysisOutput: React.FC<AnalysisOutputProps> = ({ compact = false }) => {
  const { setActiveTab, navigateTo } = useEditorStore();
  const { subprograms } = useSubprogramStore();
  const { results, activeResultFileId } = useParseStore();
  const { files, activeFileId } = useFileStore();
  const [lastRun] = useState(new Date());

  // Resolve active analysis result
  const activeResult = activeResultFileId
    ? results[activeResultFileId]
    : activeFileId
    ? results[activeFileId]
    : null;

  const analysis = activeResult?.analysis;
  const hasBackendData = !!analysis;

  // ── Dead code ──────────────────────────────────────────────────────────────
  const deadCode: string[] = analysis?.dead_code ?? [];

  // ── Bug report ─────────────────────────────────────────────────────────────
  const bugReport = analysis?.bug_report;
  const divByZero    = bugReport?.division_by_zero    ?? [];
  const nullDeref    = bugReport?.null_dereference    ?? [];
  const infiniteLoops = bugReport?.infinite_loops     ?? [];
  const unreachable  = bugReport?.unreachable_code    ?? [];

  // ── Logical errors & performance ───────────────────────────────────────────
  const logicalErrors: string[] = analysis?.logical_errors ?? [];
  const perfWarnings: string[]  = analysis?.performance_warnings ?? [];

  // ── Cyclomatic complexity ──────────────────────────────────────────────────
  const complexityMap: Record<string, number> = analysis?.cyclomatic_complexity ?? {};

  // ── Loop & exception info ──────────────────────────────────────────────────
  const loopInfo: Record<string, number>       = analysis?.loop_info ?? {};
  const exceptionsInfo: Record<string, number> = analysis?.exceptions_info ?? {};

  // ── Concurrency ────────────────────────────────────────────────────────────
  const tasks: string[]           = analysis?.concurrency_info?.tasks ?? [];
  const protectedObjects: string[] = analysis?.protected_objects ?? [];

  // ── Variables — connected to variables_analysis.py output ─────────────────
  const variablesInfo = analysis?.variables_info ?? {};
  const filePaths     = analysis?.file_paths ?? [];

  // Flat counts for the summary card
  const localVarsCount = filePaths.reduce((total, fp) => {
    const fv = variablesInfo[fp];
    if (!fv) return total;
    return total + Object.values(fv.local_variables ?? {})
      .reduce((a, v) => a + Object.keys(v).length, 0);
  }, 0);
  const globalVarsCount = filePaths.reduce((total, fp) => {
    const fv = variablesInfo[fp];
    if (!fv) return total;
    return total + Object.values(fv.global_variables ?? {})
      .reduce((a, v) => a + Object.keys(v).length, 0);
  }, 0);
  const constantsCount = filePaths.reduce((total, fp) => {
    const fv = variablesInfo[fp];
    if (!fv) return total;
    return total + Object.values(fv.global_constants ?? {})
      .reduce((a, v) => a + Object.keys(v).length, 0);
  }, 0);

  // ── Global read/write — connected to globals_analysis.py output ────────────
  // Merge across all files
  const globalRWRead  = new Set<string>();
  const globalRWWrite = new Set<string>();
  for (const fp of filePaths) {
    const rw = analysis?.global_read_write?.[fp];
    if (!rw) continue;
    (rw.read  ?? []).forEach((v: string) => globalRWRead.add(v));
    (rw.write ?? []).forEach((v: string) => globalRWWrite.add(v));
  }
  const globalRWReadArr  = Array.from(globalRWRead);
  const globalRWWriteArr = Array.from(globalRWWrite);

  // ── Control flow — connected to control_flow_extractor.py output ───────────
  // Merge across all files
  const controlFlow: Record<string, { if_conditions?: unknown[]; procedure_calls?: string[] }> = {};
  for (const fp of filePaths) {
    const cf = analysis?.control_flow_extractor?.[fp] ?? {};
    Object.assign(controlFlow, cf);
  }
  const totalBranches  = Object.values(controlFlow)
    .reduce((a, v) => a + (v.if_conditions?.length ?? 0), 0);
  const totalProcCalls = Object.values(controlFlow)
    .reduce((a, v) => a + (v.procedure_calls?.length ?? 0), 0);

  // ── Mock fallbacks ─────────────────────────────────────────────────────────
  const unusedVarsMock = mockDiagnostics.filter((d) => d.message.toLowerCase().includes('unused'));
  const deadCodeMock   = mockDiagnostics.filter((d) => d.message.toLowerCase().includes('unreachable'));

  const navigateToFile = (line: number) => {
    const file = files.find((f) => f.id === activeFileId || f.id === activeResultFileId);
    if (file) {
      setActiveTab('code');
      setTimeout(() => navigateTo(line, file.id), 100);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-3" style={{ background: 'var(--bg-base)' }}>

      {/* Header */}
      <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-600">
        <Clock size={10} />
        <span>
          {activeResult
            ? `Parsed: ${format(new Date(activeResult.parsedAt), 'MMM d, HH:mm:ss')}`
            : `Last run: ${format(lastRun, 'MMM d, HH:mm:ss')}`}
        </span>
        {hasBackendData ? (
          <span className="ml-1 px-1.5 py-0.5 rounded text-[9px]"
            style={{ background: 'rgba(74,222,128,0.1)', color: '#4ade80', border: '1px solid rgba(74,222,128,0.2)' }}>
            libadalang ✓
          </span>
        ) : (
          <span className="ml-1 px-1.5 py-0.5 rounded text-[9px]"
            style={{ background: 'rgba(250,204,21,0.08)', color: '#facc15', border: '1px solid rgba(250,204,21,0.15)' }}>
            demo data
          </span>
        )}
      </div>

      {/* ── Variables — connected to variables_analysis.py ─────────────────── */}
      {hasBackendData && (localVarsCount + globalVarsCount + constantsCount > 0) && (
        <CollapsibleCard
          icon={<Database size={13} className="text-amber-400" />}
          title="Variables"
          badge={`${localVarsCount + globalVarsCount + constantsCount} total`}
          badgeColor="text-amber-400"
          defaultOpen={true}
        >
          <VariablesSection variablesInfo={variablesInfo} filePaths={filePaths} />
        </CollapsibleCard>
      )}

      {/* ── Dead Code ──────────────────────────────────────────────────────── */}
      <CollapsibleCard
        icon={<Code2 size={13} className="text-red-400" />}
        title="Dead Code"
        badge={`${hasBackendData ? deadCode.length : deadCodeMock.length} found`}
        defaultOpen={false}
      >
        {hasBackendData ? (
          deadCode.length === 0 ? (
            <p className="text-xs text-zinc-600 font-mono">None detected</p>
          ) : (
            deadCode.map((name, i) => (
              <div key={i} className="flex items-center gap-2 py-1 px-1 rounded hover:bg-zinc-700/30 transition-colors">
                <ChevronRight size={10} className="text-red-400 flex-shrink-0" />
                <span className="text-xs font-mono text-zinc-400">{name}</span>
                <span className="text-[9px] font-mono text-zinc-600 ml-auto">unused subprogram</span>
              </div>
            ))
          )
        ) : (
          deadCodeMock.map((d) => (
            <div key={d.id} onClick={() => setActiveTab('code')}
              className="flex items-center gap-2 py-1.5 cursor-pointer hover:bg-zinc-700/30 rounded px-1 transition-colors group">
              <ChevronRight size={10} className="text-zinc-600 group-hover:text-red-400 transition-colors" />
              <span className="text-xs font-mono text-zinc-400 flex-1 truncate">{d.message}</span>
              <span className="text-[10px] font-mono text-zinc-600">{d.file}:{d.line}</span>
            </div>
          ))
        )}
      </CollapsibleCard>

      {/* ── Bug Report — connected to bug_detector.py ──────────────────────── */}
      {hasBackendData && (
        <CollapsibleCard
          icon={<Bug size={13} className="text-orange-400" />}
          title="Bug Report"
          badge={`${divByZero.length + nullDeref.length + infiniteLoops.length + unreachable.length} issues`}
          defaultOpen={false}
        >
          {[
            { label: 'Division by zero', items: divByZero,     color: 'text-red-400' },
            { label: 'Null dereference', items: nullDeref,     color: 'text-orange-400' },
            { label: 'Infinite loops',   items: infiniteLoops, color: 'text-amber-400' },
            { label: 'Unreachable code', items: unreachable,   color: 'text-zinc-500' },
          ].map(({ label, items, color }) =>
            items.length > 0 ? (
              <div key={label} className="mb-2">
                <p className={`text-[10px] font-mono font-semibold mb-1 ${color}`}>{label} ({items.length})</p>
                {items.map((b, i) => (
                  <div key={i}
                    onClick={() => b.line && navigateToFile(b.line)}
                    className="flex items-center gap-2 py-1 px-1 rounded hover:bg-zinc-700/30 cursor-pointer transition-colors">
                    <ChevronRight size={10} className={`${color} flex-shrink-0`} />
                    <span className="text-xs font-mono text-zinc-400 flex-1 truncate">
                      {b.expression ?? b.statement ?? b.note ?? label}
                    </span>
                    <span className="text-[9px] font-mono text-zinc-600">line {b.line}</span>
                  </div>
                ))}
              </div>
            ) : null
          )}
          {divByZero.length + nullDeref.length + infiniteLoops.length + unreachable.length === 0 && (
            <p className="text-xs text-zinc-600 font-mono">No bugs detected</p>
          )}
        </CollapsibleCard>
      )}

      {/* ── Logical Errors + Performance — connected to logical_error.py / performance.py */}
      {hasBackendData && (logicalErrors.length > 0 || perfWarnings.length > 0) && (
        <CollapsibleCard
          icon={<AlertTriangle size={13} className="text-amber-400" />}
          title="Warnings"
          badge={`${logicalErrors.length + perfWarnings.length} found`}
          defaultOpen={false}
        >
          {[...logicalErrors, ...perfWarnings].map((msg, i) => (
            <div key={i} className="flex items-center gap-2 py-1 px-1 rounded">
              <ChevronRight size={10} className="text-amber-400 flex-shrink-0" />
              <span className="text-xs font-mono text-zinc-400">{msg}</span>
            </div>
          ))}
        </CollapsibleCard>
      )}

      {/* ── Unused Variables (mock fallback only) ──────────────────────────── */}
      {!hasBackendData && (
        <CollapsibleCard
          icon={<AlertTriangle size={13} className="text-amber-400" />}
          title="Unused Variables"
          badge={`${unusedVarsMock.length} found`}
          defaultOpen={false}
        >
          {unusedVarsMock.map((d) => (
            <div key={d.id} onClick={() => setActiveTab('code')}
              className="flex items-center gap-2 py-1.5 cursor-pointer hover:bg-zinc-700/30 rounded px-1 transition-colors group">
              <ChevronRight size={10} className="text-zinc-600 group-hover:text-amber-400 transition-colors" />
              <span className="text-xs font-mono text-zinc-400 flex-1 truncate">{d.message}</span>
              <span className="text-[10px] font-mono text-zinc-600">{d.file}:{d.line}</span>
            </div>
          ))}
        </CollapsibleCard>
      )}

      {/* ── Cyclomatic Complexity — connected to complexity.py ─────────────── */}
      <CollapsibleCard
        icon={<BarChart2 size={13} className="text-blue-400" />}
        title="Cyclomatic Complexity"
        defaultOpen={true}
      >
        <div className="flex flex-col gap-2">
          {hasBackendData && Object.keys(complexityMap).length > 0 ? (
            Object.entries(complexityMap).map(([name, score]) => {
              const { bar, text, label } = complexityColor(score);
              return (
                <div key={name} className="flex items-center gap-3">
                  <span className="text-xs font-mono text-zinc-400 w-28 truncate flex-shrink-0">{name}</span>
                  <div className="flex-1 h-2 rounded-full bg-zinc-800 overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${Math.min((score / 10) * 100, 100)}%`, background: bar }} />
                  </div>
                  <span className={`text-[10px] font-mono font-bold w-5 text-right flex-shrink-0 ${text}`}>{score}</span>
                  <span className={`text-[9px] font-mono w-8 flex-shrink-0 ${text}`}>{label}</span>
                </div>
              );
            })
          ) : (
            subprograms.map((sub) => {
              const score = complexityMap[sub.name] ?? 2;
              const { bar, text, label } = complexityColor(score);
              return (
                <div key={sub.id} className="flex items-center gap-3">
                  <span className="text-xs font-mono text-zinc-400 w-28 truncate flex-shrink-0">{sub.name}</span>
                  <div className="flex-1 h-2 rounded-full bg-zinc-800 overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${Math.min((score / 10) * 100, 100)}%`, background: bar }} />
                  </div>
                  <span className={`text-[10px] font-mono font-bold w-5 text-right flex-shrink-0 ${text}`}>{score}</span>
                  <span className={`text-[9px] font-mono w-8 flex-shrink-0 ${text}`}>{label}</span>
                </div>
              );
            })
          )}
        </div>
      </CollapsibleCard>

      {/* ── Global Read / Write — connected to globals_analysis.py ─────────── */}
      {hasBackendData && (globalRWReadArr.length > 0 || globalRWWriteArr.length > 0) && (
        <CollapsibleCard
          icon={<RefreshCw size={13} className="text-cyan-400" />}
          title="Global Read / Write"
          badge={`${globalRWReadArr.length + globalRWWriteArr.length}`}
          defaultOpen={false}
        >
          {globalRWWriteArr.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] font-mono text-red-400 mb-1.5">Written ({globalRWWriteArr.length})</p>
              <div className="flex flex-wrap gap-1">
                {globalRWWriteArr.map((v, i) => (
                  <span key={i} className="px-1.5 py-0.5 rounded text-[9px] font-mono"
                    style={{ background: 'rgba(239,68,68,0.1)', color: '#f87171', border: '1px solid rgba(239,68,68,0.2)' }}>
                    {v}
                  </span>
                ))}
              </div>
            </div>
          )}
          {globalRWReadArr.length > 0 && (
            <div>
              <p className="text-[10px] font-mono text-blue-400 mb-1.5">Read ({globalRWReadArr.length})</p>
              <div className="flex flex-wrap gap-1">
                {globalRWReadArr.map((v, i) => (
                  <span key={i} className="px-1.5 py-0.5 rounded text-[9px] font-mono"
                    style={{ background: 'rgba(96,165,250,0.1)', color: '#93c5fd', border: '1px solid rgba(96,165,250,0.2)' }}>
                    {v}
                  </span>
                ))}
              </div>
            </div>
          )}
        </CollapsibleCard>
      )}

      {/* ── Control Flow — connected to control_flow_extractor.py ──────────── */}
      {hasBackendData && (totalBranches > 0 || totalProcCalls > 0) && (
        <CollapsibleCard
          icon={<BarChart2 size={13} className="text-indigo-400" />}
          title="Control Flow"
          badge={`${totalBranches} branches · ${totalProcCalls} calls`}
          defaultOpen={false}
        >
          <div className="grid grid-cols-2 gap-2 mb-3">
            <div className="flex items-center justify-between px-2 py-1.5 rounded bg-zinc-800/40">
              <span className="text-[10px] font-mono text-zinc-500">Branch conditions</span>
              <span className="text-sm font-mono font-bold text-indigo-400">{totalBranches}</span>
            </div>
            <div className="flex items-center justify-between px-2 py-1.5 rounded bg-zinc-800/40">
              <span className="text-[10px] font-mono text-zinc-500">Procedure calls</span>
              <span className="text-sm font-mono font-bold text-violet-400">{totalProcCalls}</span>
            </div>
          </div>
          {Object.entries(controlFlow).slice(0, 6).map(([subName, cf]) =>
            cf.if_conditions && cf.if_conditions.length > 0 ? (
              <div key={subName} className="mb-2">
                <p className="text-[9px] font-mono text-zinc-600 mb-0.5">{subName}</p>
                {(cf.if_conditions as Array<{ branch_type: string; condition_text: string }>)
                  .slice(0, 3)
                  .map((cond, i) => (
                    <div key={i} className="flex items-center gap-1 py-0.5 px-1">
                      <span className="text-[9px] font-mono px-1 rounded"
                        style={{ background: 'rgba(99,102,241,0.1)', color: '#a5b4fc' }}>
                        {cond.branch_type}
                      </span>
                      <span className="text-[9px] font-mono text-zinc-500 truncate">{cond.condition_text}</span>
                    </div>
                  ))}
              </div>
            ) : null
          )}
        </CollapsibleCard>
      )}

      {/* ── Concurrency — connected to concurrency.py / protected_analysis.py */}
      {hasBackendData && (tasks.length > 0 || protectedObjects.length > 0) && (
        <CollapsibleCard
          icon={<Activity size={13} className="text-purple-400" />}
          title="Concurrency"
          badge={`${tasks.length + protectedObjects.length}`}
          defaultOpen={false}
        >
          {tasks.length > 0 && (
            <div className="mb-2">
              <p className="text-[10px] font-mono text-zinc-500 mb-1">Tasks ({tasks.length})</p>
              {tasks.map((t, i) => (
                <div key={i} className="flex items-center gap-2 py-0.5 px-1">
                  <ChevronRight size={10} className="text-purple-400 flex-shrink-0" />
                  <span className="text-xs font-mono text-zinc-400">{t}</span>
                </div>
              ))}
            </div>
          )}
          {protectedObjects.length > 0 && (
            <div>
              <p className="text-[10px] font-mono text-zinc-500 mb-1">Protected Objects ({protectedObjects.length})</p>
              {protectedObjects.map((p, i) => (
                <div key={i} className="flex items-center gap-2 py-0.5 px-1">
                  <Shield size={10} className="text-blue-400 flex-shrink-0" />
                  <span className="text-xs font-mono text-zinc-400">{p}</span>
                </div>
              ))}
            </div>
          )}
        </CollapsibleCard>
      )}

      {/* ── Variables summary stats (loop/exception counts) ─────────────────── */}
      {hasBackendData && (localVarsCount + globalVarsCount + constantsCount > 0) && (
        <CollapsibleCard
          icon={<Zap size={13} className="text-amber-400" />}
          title="Analysis Stats"
          defaultOpen={false}
        >
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Local vars',         value: localVarsCount,    color: 'text-zinc-300' },
              { label: 'Global vars',         value: globalVarsCount,   color: 'text-amber-400' },
              { label: 'Constants',           value: constantsCount,    color: 'text-green-400' },
              { label: 'Loop count',          value: Object.values(loopInfo).reduce((a, v) => a + v, 0), color: 'text-blue-400' },
              { label: 'Exception handlers',  value: Object.values(exceptionsInfo).reduce((a, v) => a + v, 0), color: 'text-red-400' },
              { label: 'Dead subprograms',    value: deadCode.length,   color: 'text-red-400' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between px-2 py-1.5 rounded bg-zinc-800/40">
                <span className="text-[10px] font-mono text-zinc-500">{item.label}</span>
                <span className={`text-sm font-mono font-bold ${item.color}`}>{item.value}</span>
              </div>
            ))}
          </div>
        </CollapsibleCard>
      )}

      {/* ── Subprogram Summary ──────────────────────────────────────────────── */}
      {!compact && subprograms.length > 0 && (
        <CollapsibleCard
          icon={<BarChart2 size={13} className="text-purple-400" />}
          title="Subprogram Summary"
          defaultOpen={true}
        >
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Total',      value: subprograms.length,                                          color: 'text-zinc-300' },
              { label: 'Procedures', value: subprograms.filter((s) => s.kind === 'procedure').length,    color: 'text-amber-400' },
              { label: 'Functions',  value: subprograms.filter((s) => s.kind === 'function').length,     color: 'text-orange-400' },
              { label: 'With Tests', value: subprograms.filter((s) => s.testCount > 0).length,           color: 'text-green-400' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between px-2 py-1.5 rounded bg-zinc-800/40">
                <span className="text-[10px] font-mono text-zinc-500">{item.label}</span>
                <span className={`text-sm font-mono font-bold ${item.color}`}>{item.value}</span>
              </div>
            ))}
          </div>
        </CollapsibleCard>
      )}
    </div>
  );
};
