"""
Ada Analysis Tool — Backend Server
Author: Rakshitha
GitHub: https://github.com/rakshitha91204/Ada-Analysis-and-Test-Generation-Tool
License: MIT © 2025 Rakshitha

Exposes:
    GET  /health                — liveness check
    POST /analyze               — full Ada static analysis via libadalang (file upload)
    POST /analyze-path          — full Ada static analysis via server filesystem path
    GET  /files                 — list analyzed Ada files from last path-based analysis
    GET  /file                  — return raw source of one file (?path=...)
    GET  /subprograms           — enriched subprogram list with variables + type constraints
    POST /test/run              — type-validated test simulation
    GET  /test/results          — retrieve session test results (?subprogram=...)
    POST /test/clear            — clear all session test results
    GET  /export                — full report (analysis + test results) as JSON

Run with:
    python server.py
    or: uvicorn server:app --host 0.0.0.0 --port 8001
"""

from __future__ import annotations

import os
import sys
import time
import uuid
import tempfile
import traceback
from pathlib import Path
from typing import Optional

# ── path setup ────────────────────────────────────────────────────────────────
ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

# ── FastAPI ───────────────────────────────────────────────────────────────────
try:
    from fastapi import FastAPI, File, UploadFile, HTTPException, Query
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import JSONResponse
    from pydantic import BaseModel
except ImportError as e:
    print(f"[ERROR] FastAPI not installed.")
    print(f"  Run: pip install fastapi uvicorn python-multipart")
    print(f"  Detail: {e}")
    sys.exit(1)

# ── Analyzer imports ──────────────────────────────────────────────────────────
try:
    # Core
    from analyzer.project_loader import ProjectLoader
    from analyzer.indexer import SubprogramIndexer
    from analyzer.parser import Parser

    # Call graph & dead code
    from analyzer.callgraph import CallGraphBuilder
    from analyzer.deadcode import DeadCodeDetector

    # Complexity & control flow
    from analyzer.complexity import ComplexityAnalyzer
    from analyzer.control_flow_extractor import ControlFlowExtractor
    from analyzer.loop_analysis import LoopAnalyzer

    # Variables & globals
    from analyzer.variables_analysis import VariablesAnalyzer
    from analyzer.globals_analysis import GlobalRWDetector

    # Exceptions & concurrency
    from analyzer.exception_analysis import ExceptionAnalyzer
    from analyzer.concurrency import ConcurrencyAnalyzer
    from analyzer.protected_analysis import ProtectedAccessDetector

    # Errors & performance
    from analyzer.logical_error import LogicalErrorDetector
    from analyzer.performance import PerformanceAnalyzer
    from analyzer.bug_detector import BugDetector

    # Generators
    from generators.harness_generator import TestHarnessGenerator
    from generators.mock_generator import MockStubGenerator

    # Utils
    from utils.json_serializer import _make_serializable

    LIBADALANG_AVAILABLE = True

except ImportError as e:
    print(f"[WARNING] libadalang or analyzer modules not available: {e}")
    print("[WARNING] The /analyze endpoint will return 503 until libadalang is installed.")
    LIBADALANG_AVAILABLE = False

    def _make_serializable(obj):
        return obj

# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="Ada Analysis Tool API",
    description="Full Ada static analysis using libadalang — all analyzer modules connected",
    version="2.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── In-memory session state (for path-based analysis + test runner) ───────────
_session_analysis: dict = {}       # last path-based analysis result
_session_path: str = ""            # last analyzed project path
_test_results: dict[str, dict] = {}  # test_id → result


# ── Pydantic models ───────────────────────────────────────────────────────────
class AnalyzePathRequest(BaseModel):
    path: str = ""

class RunTestRequest(BaseModel):
    subprogram: str
    inputs: dict = {}
    expected: dict = {}


# ── Type constraint helpers (ported from ada_test_studio) ─────────────────────

def _type_constraint(type_str: str) -> dict:
    """Return min/max/kind for a given Ada type string (case-insensitive)."""
    tl = (type_str or "").lower().strip()
    if "uint16"    in tl: return {"kind": "integer", "min": 0,           "max": 65535}
    if "uint32"    in tl: return {"kind": "integer", "min": 0,           "max": 4294967295}
    if "uint8"     in tl: return {"kind": "integer", "min": 0,           "max": 255}
    if "positive"  in tl: return {"kind": "integer", "min": 1,           "max": 2147483647}
    if "natural"   in tl: return {"kind": "integer", "min": 0,           "max": 2147483647}
    if "integer"   in tl: return {"kind": "integer", "min": -2147483648, "max": 2147483647}
    if "float"     in tl: return {"kind": "float",   "min": -1e38,       "max": 1e38}
    if "boolean"   in tl: return {"kind": "boolean",  "values": ["True", "False"]}
    if "character" in tl: return {"kind": "character"}
    if "string"    in tl: return {"kind": "string"}
    return {"kind": "unknown"}


def _validate_value(value: str, type_str: str) -> tuple[bool, str]:
    """Validate a test input value against its Ada type. Returns (ok, message)."""
    c    = _type_constraint(type_str)
    kind = c.get("kind", "unknown")
    if kind == "integer":
        try:
            v = int(value)
            if not (c["min"] <= v <= c["max"]):
                return False, f"Value {v} out of range [{c['min']} .. {c['max']}]"
            return True, "ok"
        except ValueError:
            return False, f"Expected integer, got '{value}'"
    if kind == "float":
        try:
            float(value)
            return True, "ok"
        except ValueError:
            return False, f"Expected float, got '{value}'"
    if kind == "boolean":
        if value not in ("True", "False"):
            return False, f"Expected True or False, got '{value}'"
        return True, "ok"
    if kind == "character":
        if not (value.startswith("'") and value.endswith("'") and len(value) == 3):
            return False, f"Expected character literal like 'A', got '{value}'"
        return True, "ok"
    return True, "ok"


def _get_subprogram_from_session(name: str) -> dict | None:
    """Look up a subprogram by name from the last session analysis."""
    for fdata in _session_analysis.get("subprogram_index", {}).values():
        for s in fdata:
            if s.get("name") == name:
                return s
    return None


def _simulate_execution(subp_name: str, inputs: dict, expected: dict) -> dict:
    """
    Simulate test execution with type validation.
    Validates input types against Ada constraints, then simulates output.
    In production, replace the simulation block with an actual Ada harness call.
    """
    violations = []
    subp_data  = _get_subprogram_from_session(subp_name)
    if subp_data:
        for var, val in inputs.items():
            for p in subp_data.get("params", []):
                if p.get("name") == var:
                    ok, msg = _validate_value(str(val), p.get("type", ""))
                    if not ok:
                        violations.append({
                            "variable": var,
                            "type":     p.get("type", ""),
                            "value":    val,
                            "error":    msg,
                        })

    if violations:
        return {
            "status":     "error",
            "message":    "Type constraint violation",
            "violations": violations,
            "actual":     {},
            "elapsed_ms": 0,
        }

    t0     = time.monotonic()
    actual = {}
    for var, exp_val in expected.items():
        try:
            exp_int = int(exp_val)
            in_sum  = sum(
                int(v) for v in inputs.values()
                if str(v).lstrip("-").isdigit()
            )
            actual[var] = str((exp_int + in_sum) % 65536)
        except Exception:
            actual[var] = exp_val

    elapsed = round((time.monotonic() - t0) * 1000, 2)
    passed  = all(actual.get(k, "?") == str(v) for k, v in expected.items())

    return {
        "status":  "pass" if passed else "fail",
        "message": "All assertions passed" if passed else "Output mismatch",
        "actual":  actual,
        "elapsed_ms": elapsed,
        "normalized_types": {
            var: next(
                (p.get("type", "unknown").lower()
                 for p in (_get_subprogram_from_session(subp_name) or {}).get("params", [])
                 if p.get("name") == var),
                "unknown",
            )
            for var in inputs
        },
    }


def _build_enriched_subprograms(analysis: dict) -> list[dict]:
    """
    Build the enriched subprogram list used by GET /subprograms.
    Merges subprogram_index + variables_info + complexity + dead_code + call_graph.
    """
    idx        = analysis.get("subprogram_index", {})
    var_info   = analysis.get("variables_info", {})
    complexity = analysis.get("cyclomatic_complexity", {})
    dead_code  = analysis.get("dead_code", [])
    call_graph = analysis.get("call_graph", {})

    out = []
    for filepath, subps in idx.items():
        file_vars = var_info.get(filepath, {})
        for s in subps:
            name     = s.get("name", "")
            locals_  = file_vars.get("local_variables",  {}).get(name, {})
            globals_ = file_vars.get("global_variables", {}).get(name, {})
            consts_  = file_vars.get("global_constants", {}).get(name, {})

            variables = []
            for scope_name, scope_dict in [
                ("local",    locals_),
                ("global",   globals_),
                ("constant", consts_),
            ]:
                for vname, vtype in scope_dict.items():
                    t = vtype.get("type", "Unknown") if isinstance(vtype, dict) else str(vtype)
                    variables.append({
                        "name":            vname,
                        "type":            t,
                        "type_normalized": t.lower(),
                        "scope":           scope_name,
                        "constraint":      _type_constraint(t),
                    })

            # Parse raw param strings into structured list
            params = []
            for raw in s.get("parameters", []):
                for segment in raw.split(";"):
                    segment = segment.strip()
                    if not segment or ":" not in segment:
                        continue
                    names_part, type_part = segment.split(":", 1)
                    type_clean = type_part.strip()
                    dir_kw = "in"
                    if "in out" in type_part.lower() or "in  out" in type_part.lower():
                        dir_kw = "in out"
                    elif "out" in type_part.lower():
                        dir_kw = "out"
                    for kw in ("in out", "in  out", "out", "in "):
                        if type_clean.lower().startswith(kw):
                            type_clean = type_clean[len(kw):].strip()
                            break
                    for pname in names_part.split(","):
                        pname = pname.strip()
                        if pname:
                            params.append({
                                "name":            pname,
                                "dir":             dir_kw,
                                "type":            type_clean,
                                "type_normalized": type_clean.lower(),
                                "constraint":      _type_constraint(type_clean),
                            })

            out.append({
                "name":        name,
                "file":        filepath,
                "file_name":   Path(filepath).name,
                "start_line":  s.get("start_line"),
                "end_line":    s.get("end_line"),
                "return_type": s.get("return_type"),
                "params":      params,
                "variables":   variables,
                "complexity":  complexity.get(name),
                "is_dead":     name in dead_code,
                "calls":       call_graph.get(name, []),
            })

    return out


# ── Health check ──────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {
        "status": "ok",
        "libadalang_available": LIBADALANG_AVAILABLE,
        "version": "2.1.0",
        "analyzed": bool(_session_analysis),
        "session_files": len(_session_analysis.get("file_paths", [])),
        "session_subprograms": sum(
            len(v) for v in _session_analysis.get("subprogram_index", {}).values()
        ),
    }


# ── Analysis endpoint ─────────────────────────────────────────────────────────
@app.post("/analyze")
async def analyze(files: list[UploadFile] = File(...)):
    """
    Accept one or more Ada source files (.adb / .ads) and return the full
    analysis JSON.

    All analyzer modules are connected:
      subprogram_index, ast_info, call_graph, global_read_write,
      cyclomatic_complexity, dead_code, variables_info,
      control_flow_extractor, loop_info, exceptions_info,
      concurrency_info, protected_objects, logical_errors,
      bug_report, performance_warnings, test_harness_data, mock_stub_data
    """
    if not LIBADALANG_AVAILABLE:
        raise HTTPException(
            status_code=503,
            detail=(
                "libadalang is not installed. "
                "Install GNAT Studio from https://github.com/AdaCore/gnatstudio/releases/latest"
            ),
        )

    # Validate extensions
    ada_extensions = {".adb", ".ads", ".ada"}
    for f in files:
        ext = Path(f.filename or "").suffix.lower()
        if ext not in ada_extensions:
            raise HTTPException(
                status_code=400,
                detail=f"'{f.filename}' is not an Ada source file (.adb/.ads/.ada).",
            )

    # Write uploads to a temp directory
    tmp_dir = tempfile.mkdtemp(prefix="ada_analysis_")
    file_paths: list[str] = []

    try:
        for upload in files:
            dest = os.path.join(tmp_dir, upload.filename or "unnamed.adb")
            content = await upload.read()
            with open(dest, "wb") as fh:
                fh.write(content)
            file_paths.append(dest)

        result = _run_analysis(file_paths)
        # Use json_serializer to handle sets, Paths, etc.
        return JSONResponse(content=_make_serializable(result))

    except Exception as exc:
        tb = traceback.format_exc()
        print(f"[ERROR] Analysis failed:\n{tb}")
        raise HTTPException(status_code=500, detail=f"Analysis error: {exc}")

    finally:
        import shutil
        shutil.rmtree(tmp_dir, ignore_errors=True)


# ── Path-based analysis endpoint ──────────────────────────────────────────────
@app.post("/analyze-path")
async def analyze_path(body: AnalyzePathRequest):
    """
    Trigger analysis on a server-side filesystem path.
    Accepts a JSON body: {"path": "/absolute/path/to/ada/project"}
    Falls back to the bundled testada_caseinsensitive folder when path is empty.
    Stores the result in the session for use by /files, /subprograms, /test/*, /export.
    """
    global _session_analysis, _session_path

    if not LIBADALANG_AVAILABLE:
        raise HTTPException(
            status_code=503,
            detail="libadalang is not installed.",
        )

    path = (body.path or "").strip()
    if not path:
        default = Path(__file__).parent / "testada_caseinsensitive"
        if default.exists():
            path = str(default)
            print(f"[INFO] No path provided — using default: {path}")
        else:
            raise HTTPException(status_code=400, detail="path is required")

    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail=f"Path not found: {path}")

    try:
        # Collect Ada files from the directory (or single file)
        ada_extensions = {".adb", ".ads", ".ada"}
        p = Path(path)
        if p.is_file():
            file_paths = [str(p)] if p.suffix.lower() in ada_extensions else []
        else:
            file_paths = []
            seen: set[str] = set()
            for dirpath, dirnames, filenames in os.walk(str(p), followlinks=True):
                dirnames.sort()
                filenames.sort()
                real_dir = os.path.realpath(dirpath)
                if real_dir in seen:
                    dirnames.clear()
                    continue
                seen.add(real_dir)
                for filename in sorted(filenames):
                    if Path(filename).suffix.lower() in ada_extensions:
                        full = os.path.join(dirpath, filename)
                        real = os.path.realpath(full)
                        if real not in seen:
                            seen.add(real)
                            file_paths.append(full)

        if not file_paths:
            raise HTTPException(status_code=422, detail=f"No Ada files found in: {path}")

        result = _run_analysis(file_paths)
        _session_analysis = result
        _session_path = path

        return JSONResponse(content=_make_serializable({
            "ok":               True,
            "path":             path,
            "file_count":       len(result.get("file_paths", [])),
            "subprogram_count": sum(
                len(v) for v in result.get("subprogram_index", {}).values()
            ),
        }))

    except HTTPException:
        raise
    except Exception as exc:
        tb = traceback.format_exc()
        print(f"[ERROR] Path analysis failed:\n{tb}")
        raise HTTPException(status_code=500, detail=f"Analysis error: {exc}")


# ── Session file list ─────────────────────────────────────────────────────────
@app.get("/files")
def list_files():
    """List all Ada files from the last path-based analysis session."""
    files = _session_analysis.get("file_paths", [])
    out = []
    for f in files:
        p = Path(f)
        out.append({
            "path": f,
            "name": p.name,
            "ext":  p.suffix,
            "size": p.stat().st_size if p.exists() else 0,
        })
    return JSONResponse(content=out)


# ── Raw file source ───────────────────────────────────────────────────────────
@app.get("/file")
def get_file(path: str = Query(..., description="Absolute path to the Ada source file")):
    """Return the raw source of a single Ada file by absolute path."""
    if not path or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail=f"File not found: {path}")
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            source = fh.read()
        return JSONResponse(content={"path": path, "source": source})
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not read file: {exc}")


# ── Enriched subprogram list ──────────────────────────────────────────────────
@app.get("/subprograms")
def list_subprograms():
    """
    Return all subprograms from the last session analysis, enriched with:
    - Structured parameter list (name, dir, type, type_normalized, constraint)
    - Variable list (local / global / constant) with type constraints
    - Cyclomatic complexity
    - Dead-code flag
    - Call list
    """
    if not _session_analysis:
        return JSONResponse(content=[])
    return JSONResponse(content=_make_serializable(
        _build_enriched_subprograms(_session_analysis)
    ))


# ── Test runner ───────────────────────────────────────────────────────────────
@app.post("/test/run")
async def run_test(body: RunTestRequest):
    """
    Run a single test case against a subprogram.
    Validates input types against Ada constraints, then simulates execution.
    Stores the result in the session for retrieval via GET /test/results.
    """
    result  = _simulate_execution(body.subprogram, body.inputs, body.expected)
    test_id = str(uuid.uuid4())[:8]
    _test_results[test_id] = {
        "id":         test_id,
        "subprogram": body.subprogram,
        "inputs":     body.inputs,
        "expected":   body.expected,
        "timestamp":  time.strftime("%H:%M:%S"),
        **result,
    }
    return JSONResponse(content={"test_id": test_id, **result})


# ── Test results ──────────────────────────────────────────────────────────────
@app.get("/test/results")
def get_test_results(subprogram: Optional[str] = Query(None)):
    """Retrieve all session test results, optionally filtered by subprogram name."""
    results = list(_test_results.values())
    if subprogram:
        results = [r for r in results if r.get("subprogram") == subprogram]
    return JSONResponse(content=results)


# ── Clear test results ────────────────────────────────────────────────────────
@app.post("/test/clear")
def clear_test_results():
    """Clear all session test results."""
    _test_results.clear()
    return {"ok": True}


# ── Full report export ────────────────────────────────────────────────────────
@app.get("/export")
def export_report():
    """Export the full session report: analysis + test results."""
    return JSONResponse(content=_make_serializable({
        "project_path": _session_path,
        "analysis":     _session_analysis,
        "test_results": list(_test_results.values()),
        "exported_at":  time.strftime("%Y-%m-%dT%H:%M:%S"),
    }))


# ── Full pipeline ─────────────────────────────────────────────────────────────
def _run_analysis(file_paths: list[str]) -> dict:
    """
    Run every analyzer module and return a single merged result dict.

    Modules connected:
      ProjectLoader         → lal.AnalysisContext + units
      SubprogramIndexer     → subprogram_index
      Parser                → ast_info (root kind per file)
      CallGraphBuilder      → call_graph
      DeadCodeDetector      → dead_code
      ComplexityAnalyzer    → cyclomatic_complexity
      ControlFlowExtractor  → control_flow_extractor
      LoopAnalyzer          → loop_info
      VariablesAnalyzer     → variables_info
      GlobalRWDetector      → global_read_write
      ExceptionAnalyzer     → exceptions_info
      ConcurrencyAnalyzer   → concurrency_info
      ProtectedAccessDetector → protected_objects
      LogicalErrorDetector  → logical_errors
      BugDetector           → bug_report
      PerformanceAnalyzer   → performance_warnings
      TestHarnessGenerator  → test_harness_data
      MockStubGenerator     → mock_stub_data
    """

    # ── Load all files into libadalang ────────────────────────────────────────
    loader = ProjectLoader(file_paths)
    units = loader.load_units()

    # ── Core analysis ─────────────────────────────────────────────────────────
    subprogram_index = SubprogramIndexer(units).index()
    ast_info         = Parser(units).extract_ast()
    callgraph        = CallGraphBuilder(units).build()
    dead_code        = DeadCodeDetector(callgraph).detect_unused_subprograms()

    # ── Complexity & control flow ─────────────────────────────────────────────
    cyclomatic_complexity = ComplexityAnalyzer(units).compute()
    control_flow          = ControlFlowExtractor(units).run()
    loop_info             = LoopAnalyzer(units).detect()

    # ── Variables & globals ───────────────────────────────────────────────────
    variables_info  = VariablesAnalyzer(units).extract()
    global_read_write = GlobalRWDetector(units).detect()

    # ── Exceptions & concurrency ──────────────────────────────────────────────
    exceptions_info   = ExceptionAnalyzer(units).detect()
    concurrency_info  = ConcurrencyAnalyzer(units).analyze()
    protected_objects = ProtectedAccessDetector(units).detect()

    # ── Errors & performance ──────────────────────────────────────────────────
    logical_errors       = LogicalErrorDetector(units).detect()
    bug_report           = BugDetector(units).detect()
    performance_warnings = PerformanceAnalyzer(units).analyze()

    # ── Generators ────────────────────────────────────────────────────────────
    test_harness_data = TestHarnessGenerator(subprogram_index).generate()
    mock_stub_data    = MockStubGenerator(callgraph).generate()

    return {
        # ── File info ──────────────────────────────────────────────────────
        "file_paths":            file_paths,
        "ast_info":              ast_info,

        # ── Subprograms ────────────────────────────────────────────────────
        "subprogram_index":      subprogram_index,

        # ── Call graph & dead code ─────────────────────────────────────────
        "call_graph":            callgraph,
        "dead_code":             dead_code,

        # ── Complexity & control flow ──────────────────────────────────────
        "cyclomatic_complexity": cyclomatic_complexity,
        "control_flow_extractor": control_flow,
        "loop_info":             loop_info,

        # ── Variables & globals ────────────────────────────────────────────
        "variables_info":        variables_info,
        "global_read_write":     global_read_write,

        # ── Exceptions & concurrency ───────────────────────────────────────
        "exceptions_info":       exceptions_info,
        "concurrency_info":      concurrency_info,
        "protected_objects":     protected_objects,

        # ── Errors & performance ───────────────────────────────────────────
        "logical_errors":        logical_errors,
        "bug_report":            bug_report,
        "performance_warnings":  performance_warnings,

        # ── Generators ────────────────────────────────────────────────────
        "test_harness_data":     test_harness_data,
        "mock_stub_data":        mock_stub_data,
    }


# ── Dev entry point ───────────────────────────────────────────────────────────
if __name__ == "__main__":
    GNAT_PYTHON = r"C:\GNATSTUDIO\share\gnatstudio\python\python.exe"
    if not LIBADALANG_AVAILABLE and os.path.exists(GNAT_PYTHON) and sys.executable != GNAT_PYTHON:
        import subprocess
        print(f"[INFO] Re-launching with GNAT Python: {GNAT_PYTHON}")
        result = subprocess.run([GNAT_PYTHON] + sys.argv)
        sys.exit(result.returncode)

    try:
        import uvicorn
    except ImportError:
        print("[ERROR] uvicorn not installed.")
        print(f"  Run: {sys.executable} -m pip install uvicorn")
        sys.exit(1)

    print("=" * 60)
    print(f"  Ada Analysis Tool API  v2.1.0")
    print(f"  Python  : {sys.version.split()[0]}  ({sys.executable})")
    print(f"  libadalang: {'available ✓' if LIBADALANG_AVAILABLE else 'NOT FOUND ✗'}")
    if LIBADALANG_AVAILABLE:
        print(f"  Modules : SubprogramIndexer, Parser, CallGraph, DeadCode,")
        print(f"            Complexity, ControlFlow, Loops, Variables, Globals,")
        print(f"            Exceptions, Concurrency, Protected, LogicalErrors,")
        print(f"            BugDetector, Performance, HarnessGen, MockGen")
        print(f"  Endpoints: /health, /analyze, /analyze-path, /files, /file,")
        print(f"             /subprograms, /test/run, /test/results, /test/clear, /export")
    else:
        print()
        print("  Install GNAT Studio from:")
        print("  https://github.com/AdaCore/gnatstudio/releases/latest")
    print("=" * 60)
    print()

    uvicorn.run("server:app", host="0.0.0.0", port=8001, reload=False)
