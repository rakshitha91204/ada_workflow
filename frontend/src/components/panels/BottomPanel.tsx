import React, { useState } from 'react';
import { DiagnosticsPanel } from '../diagnostics/DiagnosticsPanel';
import { AnalysisOutput } from '../analysis/AnalysisOutput';
import { TestRunner } from '../test-cases/TestRunner';
import { LiveTestRunner } from '../test-cases/LiveTestRunner';
import { ChevronDown } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import { useSessionStore } from '../../store/useSessionStore';

type BottomTab = 'errors' | 'analysis' | 'runner' | 'live';

const tabs: { id: BottomTab; label: string }[] = [
  { id: 'errors',   label: 'Diagnostics' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'runner',   label: 'Test Runner' },
  { id: 'live',     label: 'Live Test' },
];

export const BottomPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<BottomTab>('errors');
  const { toggleBottomPanel } = useEditorStore();
  const { selectedEnrichedSubprogram } = useSessionStore();

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-surface)' }}>
      {/* Tab bar */}
      <div
        className="flex items-center justify-between border-b flex-shrink-0"
        style={{ borderColor: 'var(--border-default)' }}
      >
        <div className="flex items-center">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 text-xs font-medium transition-all border-b-2 ${
                activeTab === tab.id
                  ? 'text-amber-400 border-amber-500'
                  : 'text-zinc-500 border-transparent hover:text-zinc-300'
              }`}
            >
              {tab.label}
              {tab.id === 'live' && selectedEnrichedSubprogram && (
                <span
                  className="ml-1.5 text-[8px] font-mono px-1 rounded-full"
                  style={{ background: 'rgba(250,204,21,0.2)', color: '#facc15' }}
                >
                  {selectedEnrichedSubprogram.name}
                </span>
              )}
            </button>
          ))}
        </div>
        <button
          onClick={toggleBottomPanel}
          className="p-2 text-zinc-500 hover:text-zinc-300 transition-colors mr-1"
          title="Collapse panel"
        >
          <ChevronDown size={14} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        {activeTab === 'errors'   && <DiagnosticsPanel />}
        {activeTab === 'analysis' && <AnalysisOutput compact />}
        {activeTab === 'runner'   && <TestRunner />}
        {activeTab === 'live'     && <LiveTestRunner subprogram={selectedEnrichedSubprogram} />}
      </div>
    </div>
  );
};
