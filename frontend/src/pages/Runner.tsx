import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  CheckCircle2,
  XCircle,
  Clock,
  Download,
  FlaskConical,
  Link2,
  ChevronDown,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import { collectionsApi, environmentsApi, proxyApi, requestsApi } from '../api';
import type {
  ApiRequest,
  AssertionResult,
  AssertionRule,
  Collection,
  Environment,
  ExtractionResult,
  KeyValue,
  VariableExtractor,
} from '../types';
import MethodBadge from '../components/MethodBadge';
import { evaluateAssertions, extractVariables } from '../utils/testEngine';
import { formatDuration, keyValuesToRecord, substituteVariables } from '../utils/requestUtils';
import { type Language, translations } from '../utils/i18n';

interface RunnerStepResult {
  request: ApiRequest;
  status: number | null;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  error?: string;
  assertions: AssertionResult[];
  extractions: ExtractionResult[];
  passed: boolean;
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function Runner() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('');
  const [requests, setRequests] = useState<ApiRequest[]>([]);

  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [selectedEnvId, setSelectedEnvId] = useState<string>('');
  const [globalVars, setGlobalVars] = useState<Record<string, string>>({});

  const [delayMs, setDelayMs] = useState<number>(150);
  const [stopOnFail, setStopOnFail] = useState<boolean>(false);

  const [running, setRunning] = useState<boolean>(false);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [results, setResults] = useState<RunnerStepResult[]>([]);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  const abortRef = useRef<boolean>(false);

  const [lang, setLang] = useState<Language>(() => {
    return (localStorage.getItem('app_lang') as Language) || 'uk';
  });

  useEffect(() => {
    const handleLangChange = () => {
      setLang((localStorage.getItem('app_lang') as Language) || 'uk');
    };
    window.addEventListener('app_lang_change', handleLangChange);
    return () => window.removeEventListener('app_lang_change', handleLangChange);
  }, []);

  const t = translations[lang];

  useEffect(() => {
    let active = true;
    Promise.all([
      collectionsApi.getAll(),
      environmentsApi.getAll(),
      environmentsApi.getGlobals(),
    ])
      .then(([cols, envs, gRes]) => {
        if (!active) return;
        setCollections(cols);
        if (cols.length > 0) setSelectedCollectionId(String(cols[0].id));
        setEnvironments(envs);
        const activeEnv = envs.find((e) => e.is_active === 1);
        if (activeEnv) setSelectedEnvId(String(activeEnv.id));
        setGlobalVars(gRes.variables || {});
      })
      .catch(() => {
        // Ignore silently
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedCollectionId) {
      setRequests([]);
      return;
    }
    let active = true;
    requestsApi
      .getByCollection(Number(selectedCollectionId))
      .then((reqs) => {
        if (active) {
          setRequests(reqs);
          setResults([]);
        }
      })
      .catch(() => {
        if (active) setRequests([]);
      });
    return () => {
      active = false;
    };
  }, [selectedCollectionId]);

  const handleRun = async () => {
    if (requests.length === 0) return;

    abortRef.current = false;
    setRunning(true);
    setResults([]);
    setExpandedIds({});

    const selectedEnv = environments.find((e) => String(e.id) === selectedEnvId);
    const envVars = selectedEnv
      ? parseJsonSafe<Record<string, string>>(selectedEnv.variables, {})
      : {};
    let runtimeVars: Record<string, string> = { ...globalVars, ...envVars };

    for (let i = 0; i < requests.length; i++) {
      if (abortRef.current) break;

      setCurrentIndex(i);
      const req = requests[i];

      const parsedHeaders = parseJsonSafe<KeyValue[]>(req.headers, []);
      const headersRecord: Record<string, string> = {};
      for (const [k, v] of Object.entries(keyValuesToRecord(parsedHeaders))) {
        headersRecord[k] = substituteVariables(v, runtimeVars).resolved;
      }

      const resolvedUrl = substituteVariables(req.url, runtimeVars).resolved;
      const resolvedBody = req.body
        ? substituteVariables(req.body, runtimeVars).resolved
        : undefined;

      const effectiveBody =
        !resolvedBody || ['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())
          ? undefined
          : resolvedBody;

      if (effectiveBody) {
        const hasCt = Object.keys(headersRecord).some((k) => k.toLowerCase() === 'content-type');
        if (!hasCt) headersRecord['Content-Type'] = 'application/json';
      }

      const rules = parseJsonSafe<AssertionRule[]>(req.assertions, []);
      const extractors = parseJsonSafe<VariableExtractor[]>(req.extractors, []);

      let stepResult: RunnerStepResult;
      try {
        const res = await proxyApi.send({
          method: req.method,
          url: resolvedUrl,
          headers: headersRecord,
          body: effectiveBody,
          requestId: req.id,
        });

        const assertionRes = evaluateAssertions(rules, res);
        const { extracted, results: extractionRes } = extractVariables(extractors, res);

        // Chain extracted variables into runtimeVars for subsequent requests
        runtimeVars = { ...runtimeVars, ...extracted };

        const allAssertionsPassed = assertionRes.every((a) => a.passed);
        const httpOk = res.status >= 200 && res.status < 400;
        const passed = rules.some((r) => r.enabled) ? allAssertionsPassed : httpOk;

        stepResult = {
          request: req,
          status: res.status,
          statusText: res.statusText,
          durationMs: res.durationMs,
          sizeBytes: res.sizeBytes,
          assertions: assertionRes,
          extractions: extractionRes,
          passed,
        };
      } catch (err: unknown) {
        stepResult = {
          request: req,
          status: null,
          statusText: 'Error',
          durationMs: 0,
          sizeBytes: 0,
          error: err instanceof Error ? err.message : 'Request failed',
          assertions: [],
          extractions: [],
          passed: false,
        };
      }

      setResults((prev) => [...prev, stepResult]);
      if (!stepResult.passed) {
        setExpandedIds((prev) => ({ ...prev, [req.id]: true }));
        if (stopOnFail) break;
      }

      if (delayMs > 0 && i < requests.length - 1 && !abortRef.current) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    setCurrentIndex(-1);
    setRunning(false);
  };

  const handleStop = () => {
    abortRef.current = true;
  };

  const summary = useMemo(() => {
    const totalReqs = results.length;
    const passedReqs = results.filter((r) => r.passed).length;
    const totalAssertions = results.reduce((sum, r) => sum + r.assertions.length, 0);
    const passedAssertions = results.reduce(
      (sum, r) => sum + r.assertions.filter((a) => a.passed).length,
      0,
    );
    const totalTime = results.reduce((sum, r) => sum + r.durationMs, 0);
    const avgTime = totalReqs > 0 ? Math.round(totalTime / totalReqs) : 0;
    return { totalReqs, passedReqs, totalAssertions, passedAssertions, totalTime, avgTime };
  }, [results]);

  const handleExportReport = (format: 'json' | 'csv') => {
    if (results.length === 0) return;

    let content = '';
    let mime = 'application/json';
    let filename = 'test-report.json';

    if (format === 'json') {
      content = JSON.stringify({ summary, results }, null, 2);
    } else {
      mime = 'text/csv';
      filename = 'test-report.csv';
      const header = 'request_name,method,url,status,duration_ms,passed,assertions_passed,assertions_total';
      const lines = results.map((r) =>
        [
          `"${r.request.name.replace(/"/g, '""')}"`,
          r.request.method,
          `"${r.request.url.replace(/"/g, '""')}"`,
          r.status ?? 'ERR',
          r.durationMs,
          r.passed ? 'PASS' : 'FAIL',
          r.assertions.filter((a) => a.passed).length,
          r.assertions.length,
        ].join(','),
      );
      content = [header, ...lines].join('\r\n');
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const progressPct =
    requests.length > 0 ? Math.round((results.length / requests.length) * 100) : 0;

  return (
    <div className="flex flex-col h-full bg-[#0d0d0d] text-neutral-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 py-3.5 md:py-4 border-b border-neutral-800 bg-[#111111]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-600/15 text-emerald-400 flex items-center justify-center border border-emerald-500/25">
            <FlaskConical size={18} />
          </div>
          <div>
            <h1 className="text-base font-semibold text-neutral-100">{t.runnerTitle}</h1>
            <p className="text-xs text-neutral-400">{t.runnerSubtitle}</p>
          </div>
        </div>

        {results.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleExportReport('json')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-800 bg-[#161616] hover:bg-neutral-800 text-xs text-neutral-200 transition-colors cursor-pointer"
            >
              <Download size={13} />
              <span>{t.runnerExportJson}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportReport('csv')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-800 bg-[#161616] hover:bg-neutral-800 text-xs text-neutral-200 transition-colors cursor-pointer"
            >
              <Download size={13} />
              <span>{t.runnerExportCsv}</span>
            </button>
          </div>
        )}
      </header>

      {/* Controls */}
      <div className="p-4 md:p-6 flex flex-col gap-5 flex-1 overflow-y-auto">
        <section className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-wrap items-end gap-3 md:gap-4">
          <div className="flex flex-col gap-1.5 w-full sm:w-auto sm:min-w-[200px] sm:flex-1">
            <label className="text-xs text-neutral-400">{t.runnerSelectCollection}</label>
            <select
              value={selectedCollectionId}
              onChange={(e) => setSelectedCollectionId(e.target.value)}
              disabled={running}
              className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs text-neutral-100 outline-none cursor-pointer disabled:opacity-50"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5 w-full sm:w-auto sm:min-w-[180px] sm:flex-1">
            <label className="text-xs text-neutral-400">{t.runnerSelectEnv}</label>
            <select
              value={selectedEnvId}
              onChange={(e) => setSelectedEnvId(e.target.value)}
              disabled={running}
              className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs text-neutral-100 outline-none cursor-pointer disabled:opacity-50"
            >
              <option value="">{t.noActiveEnv}</option>
              {environments.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5 w-28">
            <label className="text-xs text-neutral-400">{t.runnerDelayMs}</label>
            <input
              type="number"
              min={0}
              max={10000}
              step={50}
              value={delayMs}
              onChange={(e) => setDelayMs(Number(e.target.value) || 0)}
              disabled={running}
              className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 outline-none disabled:opacity-50"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-neutral-300 pb-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={stopOnFail}
              onChange={(e) => setStopOnFail(e.target.checked)}
              disabled={running}
              className="accent-blue-500"
            />
            <span>{t.runnerStopOnFail}</span>
          </label>

          {running ? (
            <button
              type="button"
              onClick={handleStop}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-medium text-white transition-colors cursor-pointer"
            >
              <Square size={13} />
              <span>{t.runnerStop}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRun}
              disabled={requests.length === 0}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium text-white transition-colors cursor-pointer"
            >
              <Play size={13} />
              <span>{t.runnerStart}</span>
            </button>
          )}
        </section>

        {/* Progress Bar */}
        {(running || results.length > 0) && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>
                {running
                  ? `${t.runnerRunning} (${currentIndex + 1}/${requests.length})`
                  : `${results.length}/${requests.length}`}
              </span>
              <span className="font-mono">{progressPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-neutral-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Summary KPIs */}
        {results.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-xl border border-neutral-800 bg-[#121212] p-3.5">
              <div className="text-[11px] text-neutral-400">{t.runnerPassedReqs}</div>
              <div className="text-xl font-bold text-neutral-100 mt-1">
                {summary.passedReqs} / {summary.totalReqs}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-[#121212] p-3.5">
              <div className="text-[11px] text-neutral-400">{t.runnerPassedTests}</div>
              <div className="text-xl font-bold text-emerald-400 mt-1">
                {summary.passedAssertions} / {summary.totalAssertions}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-[#121212] p-3.5">
              <div className="text-[11px] text-neutral-400">{t.runnerTotalTime}</div>
              <div className="text-xl font-bold text-neutral-100 mt-1">
                {formatDuration(summary.totalTime)}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-[#121212] p-3.5">
              <div className="text-[11px] text-neutral-400">{t.runnerAvgTime}</div>
              <div className="text-xl font-bold text-blue-400 mt-1">
                {formatDuration(summary.avgTime)}
              </div>
            </div>
          </div>
        )}

        {/* Empty / Ready States */}
        {requests.length === 0 ? (
          <div className="rounded-xl border border-neutral-800 bg-[#121212] p-8 text-center text-xs text-neutral-400">
            {t.runnerNoRequests}
          </div>
        ) : results.length === 0 && !running ? (
          <div className="rounded-xl border border-neutral-800 bg-[#121212] p-8 text-center text-xs text-neutral-400">
            {t.runnerReadyPrompt}
          </div>
        ) : null}

        {/* Results List */}
        {results.length > 0 && (
          <div className="flex flex-col gap-2">
            {results.map((step, idx) => {
              const isExpanded = Boolean(expandedIds[step.request.id]);
              return (
                <div
                  key={`${step.request.id}-${idx}`}
                  className="rounded-xl border border-neutral-800 bg-[#121212] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedIds((prev) => ({
                        ...prev,
                        [step.request.id]: !isExpanded,
                      }))
                    }
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-neutral-800/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isExpanded ? (
                        <ChevronDown size={14} className="text-neutral-500 shrink-0" />
                      ) : (
                        <ChevronRight size={14} className="text-neutral-500 shrink-0" />
                      )}
                      {step.passed ? (
                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle size={16} className="text-red-400 shrink-0" />
                      )}
                      <MethodBadge method={step.request.method} size="sm" />
                      <span className="text-xs font-medium text-neutral-100 truncate">
                        {step.request.name}
                      </span>
                      <span className="text-[11px] font-mono text-neutral-500 truncate hidden md:inline">
                        {step.request.url}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 text-xs font-mono">
                      {step.assertions.length > 0 && (
                        <span className="text-neutral-400">
                          {step.assertions.filter((a) => a.passed).length}/{step.assertions.length} tests
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] ${
                          step.status && step.status < 400
                            ? 'bg-emerald-950/50 text-emerald-400 border-emerald-800/50'
                            : 'bg-red-950/50 text-red-400 border-red-800/50'
                        }`}
                      >
                        {step.status ?? 'ERR'}
                      </span>
                      <span className="text-neutral-400 flex items-center gap-1">
                        <Clock size={11} />
                        {formatDuration(step.durationMs)}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-neutral-800 bg-[#0e0e0e] p-4 flex flex-col gap-3">
                      {step.error && (
                        <div className="text-xs text-red-400 font-mono">{step.error}</div>
                      )}

                      {step.assertions.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          {step.assertions.map((a) => (
                            <div
                              key={a.ruleId}
                              className={`flex items-center justify-between px-3 py-1.5 rounded border text-xs ${
                                a.passed
                                  ? 'border-emerald-800/40 bg-emerald-950/20 text-emerald-300'
                                  : 'border-red-800/40 bg-red-950/20 text-red-300'
                              }`}
                            >
                              <span>{a.label}</span>
                              <span className="font-mono text-[11px]">actual: {a.actual}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {step.extractions.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {step.extractions.map((ext) => (
                            <span
                              key={ext.extractorId}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-blue-800/40 bg-blue-950/20 text-xs font-mono text-blue-300"
                            >
                              <Link2 size={11} />
                              {`{{${ext.variableName}}} = ${ext.success ? ext.value : 'N/A'}`}
                            </span>
                          ))}
                        </div>
                      )}

                      {step.assertions.length === 0 && step.extractions.length === 0 && !step.error && (
                        <span className="text-xs text-neutral-500">
                          {step.status} {step.statusText}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {running && (
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <Loader2 size={14} className="animate-spin text-emerald-400" />
            <span>{t.runnerRunning}</span>
          </div>
        )}
      </div>
    </div>
  );
}
