/**
 * useSessionStore.ts
 * ==================
 * Zustand store for the path-based analysis session.
 * Manages:
 *  - The server-side project path
 *  - Enriched subprograms from GET /subprograms
 *  - The currently selected enriched subprogram
 *  - Loading / error state
 */

import { create } from 'zustand';
import {
  EnrichedSubprogram,
  analyzeByPath,
  getEnrichedSubprograms,
} from '../utils/apiClient';

interface SessionStore {
  /** The server-side path last analyzed */
  projectPath: string;
  /** Enriched subprograms from the backend */
  enrichedSubprograms: EnrichedSubprogram[];
  /** Currently selected enriched subprogram */
  selectedEnrichedSubprogram: EnrichedSubprogram | null;
  /** Whether a path-based analysis is in progress */
  analyzing: boolean;
  /** Last error message, if any */
  error: string | null;
  /** File count from last analysis */
  fileCount: number;

  /** Trigger a path-based analysis on the backend */
  analyzeProject: (path: string) => Promise<void>;
  /** Select an enriched subprogram by name */
  selectEnrichedSubprogram: (name: string | null) => void;
  /** Manually refresh enriched subprograms from the backend */
  refreshSubprograms: () => Promise<void>;
  /** Clear the session */
  clearSession: () => void;
}

export const useSessionStore = create<SessionStore>((set, get) => ({
  projectPath: '',
  enrichedSubprograms: [],
  selectedEnrichedSubprogram: null,
  analyzing: false,
  error: null,
  fileCount: 0,

  analyzeProject: async (path: string) => {
    set({ analyzing: true, error: null });
    try {
      const response = await analyzeByPath(path);
      set({ projectPath: response.path, fileCount: response.file_count });

      // Fetch enriched subprograms after analysis completes
      const subprograms = await getEnrichedSubprograms();
      set({ enrichedSubprograms: subprograms, analyzing: false });

      // Auto-select first subprogram if none selected
      if (subprograms.length > 0 && !get().selectedEnrichedSubprogram) {
        set({ selectedEnrichedSubprogram: subprograms[0] });
      }
    } catch (err) {
      set({
        analyzing: false,
        error: err instanceof Error ? err.message : 'Analysis failed',
      });
    }
  },

  selectEnrichedSubprogram: (name: string | null) => {
    if (!name) {
      set({ selectedEnrichedSubprogram: null });
      return;
    }
    const found = get().enrichedSubprograms.find((s) => s.name === name) ?? null;
    set({ selectedEnrichedSubprogram: found });
  },

  refreshSubprograms: async () => {
    try {
      const subprograms = await getEnrichedSubprograms();
      set({ enrichedSubprograms: subprograms });
    } catch {
      // silently ignore
    }
  },

  clearSession: () => {
    set({
      projectPath: '',
      enrichedSubprograms: [],
      selectedEnrichedSubprogram: null,
      error: null,
      fileCount: 0,
    });
  },
}));
