/**
 * apiClient.ts
 * ============
 * Thin wrapper around the Python FastAPI backend.
 *
 * The Vite dev-server proxies /api → http://localhost:8001, so all
 * fetch calls use relative URLs and work without CORS issues in dev.
 * In production, point VITE_API_BASE_URL at the deployed server.
 */

/// <reference types="vite/client" />

import { AdaAnalysisResult } from './adaAnalyzer';

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface BackendFile {
  name: string;
  content: string;
}

export interface HealthResponse {
  status: string;
  libadalang_available: boolean;
  version?: string;
  analyzed?: boolean;
  session_files?: number;
  session_subprograms?: number;
}

// ── Types for path-based analysis session ─────────────────────────────────────

export interface SessionFile {
  path: string;
  name: string;
  ext: string;
  size: number;
}

export interface TypeConstraint {
  kind: 'integer' | 'float' | 'boolean' | 'character' | 'string' | 'unknown';
  min?: number;
  max?: number;
  values?: string[];
}

export interface EnrichedParam {
  name: string;
  dir: 'in' | 'out' | 'in out';
  type: string;
  type_normalized: string;
  constraint: TypeConstraint;
}

export interface EnrichedVariable {
  name: string;
  type: string;
  type_normalized: string;
  scope: 'local' | 'global' | 'constant';
  constraint: TypeConstraint;
}

export interface EnrichedSubprogram {
  name: string;
  file: string;
  file_name: string;
  start_line: number | null;
  end_line: number | null;
  return_type: string | null;
  params: EnrichedParam[];
  variables: EnrichedVariable[];
  complexity: number | null;
  is_dead: boolean;
  calls: string[];
}

export interface TestRunResult {
  test_id: string;
  status: 'pass' | 'fail' | 'error';
  message: string;
  actual: Record<string, string>;
  elapsed_ms: number;
  violations?: Array<{ variable: string; type: string; value: string; error: string }>;
  normalized_types?: Record<string, string>;
}

export interface SessionTestResult extends TestRunResult {
  id: string;
  subprogram: string;
  inputs: Record<string, string>;
  expected: Record<string, string>;
  timestamp: string;
}

export interface AnalyzePathResponse {
  ok: boolean;
  path: string;
  file_count: number;
  subprogram_count: number;
}

// ── Health check ──────────────────────────────────────────────────────────────

/**
 * Ping the backend. Returns null if the server is unreachable.
 */
export async function checkHealth(): Promise<HealthResponse | null> {
  try {
    const res = await fetch(`${BASE_URL}/health`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

// ── File-upload analysis ──────────────────────────────────────────────────────

/**
 * Send one or more Ada source files to the backend for analysis.
 *
 * @param files  Array of { name, content } objects (in-memory Ada files).
 * @returns      The full AdaAnalysisResult from the backend.
 * @throws       Error with a descriptive message on failure.
 */
export async function analyzeFiles(files: BackendFile[]): Promise<AdaAnalysisResult> {
  if (files.length === 0) {
    throw new Error('No files provided for analysis.');
  }

  const formData = new FormData();
  for (const file of files) {
    const blob = new Blob([file.content], { type: 'text/plain' });
    formData.append('files', blob, file.name);
  }

  const res = await fetch(`${BASE_URL}/analyze`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {
      // ignore JSON parse errors
    }
    throw new Error(`Backend analysis failed: ${detail}`);
  }

  return (await res.json()) as AdaAnalysisResult;
}

/**
 * Analyse a single Ada file by name + content.
 * Convenience wrapper around analyzeFiles().
 */
export async function analyzeSingleFile(
  name: string,
  content: string
): Promise<AdaAnalysisResult> {
  return analyzeFiles([{ name, content }]);
}

// ── Path-based analysis ───────────────────────────────────────────────────────

/**
 * Trigger analysis on a server-side filesystem path.
 * The backend walks the directory, runs all analyzers, and stores the result
 * in its session for use by getSessionFiles(), getEnrichedSubprograms(), etc.
 *
 * @param path  Absolute path to an Ada project directory or single file.
 *              Pass an empty string to use the backend's default test folder.
 */
export async function analyzeByPath(path: string): Promise<AnalyzePathResponse> {
  const res = await fetch(`${BASE_URL}/analyze-path`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch { /* ignore */ }
    throw new Error(`Path analysis failed: ${detail}`);
  }

  return (await res.json()) as AnalyzePathResponse;
}

// ── Session data ──────────────────────────────────────────────────────────────

/**
 * List all Ada files from the last path-based analysis session.
 */
export async function getSessionFiles(): Promise<SessionFile[]> {
  const res = await fetch(`${BASE_URL}/files`);
  if (!res.ok) return [];
  return (await res.json()) as SessionFile[];
}

/**
 * Get the raw source of a single Ada file by absolute path.
 */
export async function getFileSource(path: string): Promise<{ path: string; source: string } | null> {
  try {
    const res = await fetch(`${BASE_URL}/file?path=${encodeURIComponent(path)}`);
    if (!res.ok) return null;
    return (await res.json()) as { path: string; source: string };
  } catch {
    return null;
  }
}

/**
 * Get all subprograms from the last session, enriched with:
 * - Structured params (name, dir, type, constraint)
 * - Variables (local/global/constant) with type constraints
 * - Complexity, dead-code flag, call list
 */
export async function getEnrichedSubprograms(): Promise<EnrichedSubprogram[]> {
  const res = await fetch(`${BASE_URL}/subprograms`);
  if (!res.ok) return [];
  return (await res.json()) as EnrichedSubprogram[];
}

// ── Test runner ───────────────────────────────────────────────────────────────

/**
 * Run a single test case against a subprogram.
 * The backend validates input types against Ada constraints and simulates execution.
 *
 * @param subprogram  Name of the Ada subprogram to test.
 * @param inputs      Map of parameter name → value string.
 * @param expected    Map of output parameter name → expected value string.
 */
export async function runTest(
  subprogram: string,
  inputs: Record<string, string>,
  expected: Record<string, string>
): Promise<TestRunResult> {
  const res = await fetch(`${BASE_URL}/test/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subprogram, inputs, expected }),
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch { /* ignore */ }
    throw new Error(`Test run failed: ${detail}`);
  }

  return (await res.json()) as TestRunResult;
}

/**
 * Retrieve all session test results, optionally filtered by subprogram name.
 */
export async function getTestResults(subprogram?: string): Promise<SessionTestResult[]> {
  const url = subprogram
    ? `${BASE_URL}/test/results?subprogram=${encodeURIComponent(subprogram)}`
    : `${BASE_URL}/test/results`;
  const res = await fetch(url);
  if (!res.ok) return [];
  return (await res.json()) as SessionTestResult[];
}

/**
 * Clear all session test results on the backend.
 */
export async function clearTestResults(): Promise<void> {
  await fetch(`${BASE_URL}/test/clear`, { method: 'POST' });
}

/**
 * Export the full session report (analysis + test results) as a JSON blob.
 */
export async function exportSessionReport(): Promise<object | null> {
  try {
    const res = await fetch(`${BASE_URL}/export`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
