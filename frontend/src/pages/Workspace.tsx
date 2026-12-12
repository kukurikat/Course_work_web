import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Send,
  Save,
  Plus,
  Loader2,
  Copy,
  Check,
  Wand2,
  AlertCircle,
  CheckCircle2,
  Layers,
  Clock,
  HardDrive,
  Code2,
  FileCode2,
  GitCompare,
  Terminal,
  KeyRound,
  FlaskConical,
  Link2,
  Trash2,
} from 'lucide-react';
import { environmentsApi, historyApi, proxyApi } from '../api';
import type {
  ApiRequest,
  AssertionResult,
  AssertionRule,
  AssertionType,
  AuthConfig,
  AuthType,
  Environment,
  ExtractionResult,
  HistoryEntry,
  HttpMethod,
  KeyValue,
  ProxyResponse,
  VariableExtractor,
} from '../types';
import { evaluateAssertions, extractVariables } from '../utils/testEngine';
import MethodBadge from '../components/MethodBadge';
import KeyValueEditor from '../components/KeyValueEditor';
import SaveRequestModal from '../components/SaveRequestModal';
import CodeSnippetModal from '../components/CodeSnippetModal';
import ImportCurlModal from '../components/ImportCurlModal';
import type { ParsedCurlRequest } from '../utils/curlParser';
import VariableAutocompleteInput, {
  type VariableSuggestion,
} from '../components/VariableAutocompleteInput';
import {
  formatBytes,
  formatDuration,
  keyValuesToRecord,
  paramsToUrl,
  substituteVariables,
  tryPrettyPrintBody,
  urlToParams,
  validateAndFormatJson,
} from '../utils/requestUtils';
import { generateTypeScriptTypes } from '../utils/typeGenerator';
import { computeLineDiff } from '../utils/diffUtils';
import { type Language, translations } from '../utils/i18n';

const HTTP_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

const METHOD_TEXT_COLOR: Record<HttpMethod, string> = {
  GET: 'text-emerald-400',
  POST: 'text-blue-400',
  PUT: 'text-amber-400',
  PATCH: 'text-orange-400',
  DELETE: 'text-red-400',
  HEAD: 'text-purple-400',
  OPTIONS: 'text-neutral-300',
};

const QUICK_EXAMPLES = [
  { label: 'GET httpbin', method: 'GET' as HttpMethod, url: 'https://httpbin.org/get?test=hello' },
  { label: 'POST JSONPlaceholder', method: 'POST' as HttpMethod, url: 'https://jsonplaceholder.typicode.com/posts' },
  { label: 'GET GitHub Zen', method: 'GET' as HttpMethod, url: 'https://api.github.com/zen' },
];

type RequestTab = 'params' | 'auth' | 'headers' | 'body' | 'tests';
type BodyMode = 'none' | 'json' | 'text';
type ResponseTab = 'body' | 'headers' | 'types' | 'diff' | 'tests';

const DEFAULT_AUTH: AuthConfig = {
  type: 'none',
  bearerToken: '',
  basicUsername: '',
  basicPassword: '',
  apiKeyName: 'X-API-Key',
  apiKeyValue: '',
  apiKeyIn: 'header',
};

interface LocationState {
  loadRequest?: ApiRequest;
  loadHistory?: HistoryEntry;
}

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getStatusBadgeStyle(status: number): string {
  if (status >= 200 && status < 300) {
    return 'bg-emerald-950/60 text-emerald-400 border-emerald-800/50';
  }
  if (status >= 300 && status < 400) {
    return 'bg-blue-950/60 text-blue-400 border-blue-800/50';
  }
  if (status >= 400 && status < 500) {
    return 'bg-amber-950/60 text-amber-400 border-amber-800/50';
  }
  return 'bg-red-950/60 text-red-400 border-red-800/50';
}

function getInitialState(navState: LocationState | null) {
  if (navState?.loadRequest) {
    const req = navState.loadRequest;
    const parsedHeaders = parseJsonSafe<KeyValue[]>(req.headers, []);
    const parsedParams = parseJsonSafe<KeyValue[]>(req.params, []);
    const parsedAssertions = parseJsonSafe<AssertionRule[]>(req.assertions ?? '[]', []);
    const parsedExtractors = parseJsonSafe<VariableExtractor[]>(req.extractors ?? '[]', []);
    return {
      savedRequestId: req.id,
      savedCollectionId: req.collection_id,
      requestName: req.name,
      method: ((req.method.toUpperCase() as HttpMethod) || 'GET'),
      url: req.url,
      params: parsedParams.length > 0 ? parsedParams : urlToParams(req.url),
      headers: parsedHeaders,
      body: req.body || '',
      bodyMode: (req.body ? 'json' : 'none') as BodyMode,
      assertions: parsedAssertions,
      extractors: parsedExtractors,
      response: null as ProxyResponse | null,
      lastExecutedMethod: null as string | null,
    };
  }

  if (navState?.loadHistory) {
    const entry = navState.loadHistory;
    const reqHeadersObj = parseJsonSafe<Record<string, string>>(entry.request_headers, {});
    const headerRows: KeyValue[] = Object.entries(reqHeadersObj).map(([key, value]) => ({
      key,
      value,
      enabled: true,
    }));
    const hasResponse = entry.status_code !== null;
    return {
      savedRequestId: entry.request_id,
      savedCollectionId: null,
      requestName: 'From History',
      method: ((entry.method.toUpperCase() as HttpMethod) || 'GET'),
      url: entry.url,
      params: urlToParams(entry.url),
      headers: headerRows,
      body: entry.request_body || '',
      bodyMode: (entry.request_body ? 'json' : 'none') as BodyMode,
      assertions: [] as AssertionRule[],
      extractors: [] as VariableExtractor[],
      response: hasResponse
        ? {
            status: entry.status_code!,
            statusText: entry.status_text ?? '',
            headers: parseJsonSafe<Record<string, string>>(entry.response_headers, {}),
            body: entry.response_body,
            durationMs: entry.duration_ms ?? 0,
            sizeBytes: entry.size_bytes ?? 0,
          }
        : null,
      lastExecutedMethod: hasResponse ? entry.method : null,
    };
  }

  return {
    savedRequestId: null as number | null,
    savedCollectionId: null as number | null,
    requestName: 'Untitled Request',
    method: 'GET' as HttpMethod,
    url: 'https://httpbin.org/get',
    params: [] as KeyValue[],
    headers: [] as KeyValue[],
    body: '',
    bodyMode: 'none' as BodyMode,
    assertions: [] as AssertionRule[],
    extractors: [] as VariableExtractor[],
    response: null as ProxyResponse | null,
    lastExecutedMethod: null as string | null,
  };
}

export default function Workspace() {
  const location = useLocation();
  const [initial] = useState(() => getInitialState(location.state as LocationState | null));

  // Request builder state
  const [savedRequestId, setSavedRequestId] = useState<number | null>(initial.savedRequestId);
  const [savedCollectionId, setSavedCollectionId] = useState<number | null>(initial.savedCollectionId);
  const [requestName, setRequestName] = useState<string>(initial.requestName);
  const [method, setMethod] = useState<HttpMethod>(initial.method);
  const [url, setUrl] = useState<string>(initial.url);
  const [params, setParams] = useState<KeyValue[]>(initial.params);
  const [headers, setHeaders] = useState<KeyValue[]>(initial.headers);
  const [bodyMode, setBodyMode] = useState<BodyMode>(initial.bodyMode);
  const [body, setBody] = useState<string>(initial.body);
  const [auth, setAuth] = useState<AuthConfig>(DEFAULT_AUTH);
  const [assertions, setAssertions] = useState<AssertionRule[]>(initial.assertions);
  const [extractors, setExtractors] = useState<VariableExtractor[]>(initial.extractors);
  const [activeTab, setActiveTab] = useState<RequestTab>('params');

  // Test & Extraction results
  const [assertionResults, setAssertionResults] = useState<AssertionResult[]>([]);
  const [extractionResults, setExtractionResults] = useState<ExtractionResult[]>([]);

  // Modals
  const [snippetModalOpen, setSnippetModalOpen] = useState(false);
  const [curlModalOpen, setCurlModalOpen] = useState(false);

  // Response state
  const [response, setResponse] = useState<ProxyResponse | null>(initial.response);
  const [lastExecutedMethod, setLastExecutedMethod] = useState<string | null>(initial.lastExecutedMethod);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [responseTab, setResponseTab] = useState<ResponseTab>('body');
  const [prettyResponse, setPrettyResponse] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copiedTypes, setCopiedTypes] = useState(false);

  // History runs for Diff selection
  const [allHistoryItems, setAllHistoryItems] = useState<HistoryEntry[]>([]);
  const [diffScope, setDiffScope] = useState<'same-url' | 'all'>('same-url');
  const [selectedDiffId, setSelectedDiffId] = useState<number | null>(null);

  // Language state synchronized with localStorage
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

  // Environment & Save modal state
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [globalVars, setGlobalVars] = useState<Record<string, string>>({});
  const [switchingEnv, setSwitchingEnv] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);

  // Load environments and globals for top bar and autocomplete
  useEffect(() => {
    let active = true;
    Promise.all([environmentsApi.getAll(), environmentsApi.getGlobals()])
      .then(([envs, gRes]) => {
        if (!active) return;
        setEnvironments(envs);
        setGlobalVars(gRes.variables || {});
      })
      .catch(() => {
        // Ignore silently if backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  const activeEnv = useMemo(
    () => environments.find((e) => e.is_active === 1) ?? null,
    [environments],
  );

  const activeVars = useMemo(() => {
    const envVars = activeEnv
      ? parseJsonSafe<Record<string, string>>(activeEnv.variables, {})
      : {};
    return { ...globalVars, ...envVars };
  }, [activeEnv, globalVars]);

  const variableSuggestions = useMemo<VariableSuggestion[]>(() => {
    const list: VariableSuggestion[] = [];
    const envVars = activeEnv
      ? parseJsonSafe<Record<string, string>>(activeEnv.variables, {})
      : {};

    for (const [name, val] of Object.entries(envVars)) {
      list.push({ name, value: String(val), source: 'env' });
    }

    for (const [name, val] of Object.entries(globalVars)) {
      if (!Object.prototype.hasOwnProperty.call(envVars, name)) {
        list.push({ name, value: String(val), source: 'global' });
      }
    }

    return list;
  }, [activeEnv, globalVars]);

  const urlSubstitution = useMemo(() => {
    if (!url.includes('{{')) return null;
    return substituteVariables(url, activeVars);
  }, [url, activeVars]);

  const handleEnvironmentChange = async (value: string) => {
    setSwitchingEnv(true);
    try {
      if (!value) {
        await environmentsApi.deactivateAll();
        setEnvironments((prev) => prev.map((e) => ({ ...e, is_active: 0 })));
      } else {
        const id = Number(value);
        const updated = await environmentsApi.activate(id);
        setEnvironments((prev) =>
          prev.map((e) => (e.id === id ? updated : { ...e, is_active: 0 })),
        );
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to switch environment');
    } finally {
      setSwitchingEnv(false);
    }
  };

  // Two-way sync: URL input -> Params table
  const handleUrlChange = (nextUrl: string) => {
    setUrl(nextUrl);
    setParams((prev) => urlToParams(nextUrl, prev));
  };

  // Two-way sync: Params table -> URL input
  const handleParamsChange = (nextParams: KeyValue[]) => {
    setParams(nextParams);
    setUrl((prevUrl) => paramsToUrl(prevUrl, nextParams));
  };

  // JSON validation for Body tab
  const jsonValidation = useMemo(() => {
    if (bodyMode !== 'json') return { valid: true, formatted: body };
    return validateAndFormatJson(body);
  }, [body, bodyMode]);

  // Response pretty-printing
  const parsedResponseBody = useMemo(() => {
    if (!response) return { isJson: false, formatted: '' };
    return tryPrettyPrintBody(response.body);
  }, [response]);

  // Generated TypeScript interfaces
  const generatedTypes = useMemo(() => {
    if (!response || !response.body) return '';
    return generateTypeScriptTypes(response.body, 'ApiResponse');
  }, [response]);

  // Diff candidates depending on selected scope
  const diffHistoryCandidates = useMemo(() => {
    const trimmedUrl = url.trim().toLowerCase();
    if (diffScope === 'same-url') {
      return allHistoryItems.filter(
        (item) => item.url.trim().toLowerCase() === trimmedUrl && item.response_body,
      );
    }
    return allHistoryItems.filter((item) => item.response_body);
  }, [allHistoryItems, diffScope, url]);

  // Diff with chosen historical run: use selectedDiffId if valid in candidates, otherwise fallback to first candidate
  const effectiveDiffId = useMemo(() => {
    if (diffHistoryCandidates.length === 0) return null;
    if (selectedDiffId && diffHistoryCandidates.some((c) => c.id === selectedDiffId)) {
      return selectedDiffId;
    }
    return diffHistoryCandidates[0].id;
  }, [diffHistoryCandidates, selectedDiffId]);

  const selectedDiffTarget = useMemo(() => {
    if (!effectiveDiffId) return null;
    return diffHistoryCandidates.find((h) => h.id === effectiveDiffId) ?? null;
  }, [effectiveDiffId, diffHistoryCandidates]);

  const diffLines = useMemo(() => {
    if (!response || !selectedDiffTarget || !selectedDiffTarget.response_body) return [];
    const prevFormatted = tryPrettyPrintBody(selectedDiffTarget.response_body).formatted;
    const currFormatted = parsedResponseBody.formatted || response.body;
    return computeLineDiff(prevFormatted, currFormatted);
  }, [response, selectedDiffTarget, parsedResponseBody]);

  const handleFormatBody = () => {
    const res = validateAndFormatJson(body);
    if (res.valid) {
      setBody(res.formatted);
    }
  };

  const handleAddJsonHeader = () => {
    const exists = headers.some(
      (h) => h.key.trim().toLowerCase() === 'content-type' && h.enabled,
    );
    if (!exists) {
      setHeaders([...headers, { key: 'Content-Type', value: 'application/json', enabled: true }]);
    }
  };

  const handleReset = () => {
    setSavedRequestId(null);
    setSavedCollectionId(null);
    setRequestName('Untitled Request');
    setMethod('GET');
    setUrl('');
    setParams([]);
    setHeaders([]);
    setBodyMode('none');
    setBody('');
    setAuth(DEFAULT_AUTH);
    setAssertions([]);
    setExtractors([]);
    setAssertionResults([]);
    setExtractionResults([]);
    setResponse(null);
    setLastExecutedMethod(null);
    setErrorMsg(null);
  };

  const handleImportCurl = (parsed: ParsedCurlRequest) => {
    setSavedRequestId(null);
    setSavedCollectionId(null);
    setRequestName('Imported cURL');
    setMethod(parsed.method);
    setUrl(parsed.url);
    setParams(parsed.params);
    setHeaders(parsed.headers);
    setBody(parsed.body);
    setBodyMode(parsed.bodyMode);
    if (parsed.auth) {
      setAuth({ ...DEFAULT_AUTH, ...parsed.auth });
    } else {
      setAuth(DEFAULT_AUTH);
    }
    setAssertions([]);
    setExtractors([]);
    setAssertionResults([]);
    setExtractionResults([]);
    setResponse(null);
    setErrorMsg(null);
  };

  const buildAuthInjection = () => {
    const authHeaders: Record<string, string> = {};
    let authQueryParam: { key: string; value: string } | null = null;

    if (auth.type === 'bearer' && auth.bearerToken.trim()) {
      const token = substituteVariables(auth.bearerToken.trim(), activeVars).resolved;
      authHeaders['Authorization'] = `Bearer ${token}`;
    } else if (auth.type === 'basic' && (auth.basicUsername || auth.basicPassword)) {
      const user = substituteVariables(auth.basicUsername, activeVars).resolved;
      const pass = substituteVariables(auth.basicPassword, activeVars).resolved;
      const encoded = btoa(unescape(encodeURIComponent(`${user}:${pass}`)));
      authHeaders['Authorization'] = `Basic ${encoded}`;
    } else if (auth.type === 'apikey' && auth.apiKeyName.trim() && auth.apiKeyValue.trim()) {
      const kName = substituteVariables(auth.apiKeyName.trim(), activeVars).resolved;
      const kVal = substituteVariables(auth.apiKeyValue.trim(), activeVars).resolved;
      if (auth.apiKeyIn === 'header') {
        authHeaders[kName] = kVal;
      } else {
        authQueryParam = { key: kName, value: kVal };
      }
    }

    return { authHeaders, authQueryParam };
  };

  const handleSend = async () => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setErrorMsg('Please enter a request URL.');
      return;
    }

    setSending(true);
    setErrorMsg(null);

    const { authHeaders, authQueryParam } = buildAuthInjection();
    const headersRecord = {
      ...authHeaders,
      ...keyValuesToRecord(headers),
    };
    const hasContentType = Object.keys(headersRecord).some(
      (k) => k.toLowerCase() === 'content-type',
    );
    if (bodyMode === 'json' && body.trim() && !hasContentType) {
      headersRecord['Content-Type'] = 'application/json';
    }

    let targetUrl = trimmedUrl;
    if (authQueryParam) {
      const sep = targetUrl.includes('?') ? '&' : '?';
      targetUrl = `${targetUrl}${sep}${encodeURIComponent(authQueryParam.key)}=${encodeURIComponent(authQueryParam.value)}`;
    }

    const effectiveBody =
      bodyMode === 'none' || ['GET', 'HEAD', 'OPTIONS'].includes(method)
        ? undefined
        : body;

    try {
      // Fetch recent history items for diff comparison
      try {
        const hist = await historyApi.getPage(100, 0);
        setAllHistoryItems(hist.items);
      } catch {
        setAllHistoryItems([]);
      }

      const res = await proxyApi.send({
        method,
        url: targetUrl,
        headers: headersRecord,
        body: effectiveBody,
        requestId: savedRequestId ?? undefined,
      });
      setResponse(res);
      setLastExecutedMethod(method);
      setResponseTab('body');

      // Evaluate Assertions
      const aResults = evaluateAssertions(assertions, res);
      setAssertionResults(aResults);

      // Extract Variables for Request Chaining
      const { extracted, results: eResults } = extractVariables(extractors, res);
      setExtractionResults(eResults);

      const extractedEntries = Object.entries(extracted);
      if (extractedEntries.length > 0) {
        if (activeEnv) {
          const currentEnvVars = parseJsonSafe<Record<string, string>>(activeEnv.variables, {});
          const merged = { ...currentEnvVars, ...extracted };
          const updatedEnv = await environmentsApi.update(activeEnv.id, { variables: merged });
          setEnvironments((prev) => prev.map((e) => (e.id === updatedEnv.id ? updatedEnv : e)));
        } else {
          const mergedGlobals = { ...globalVars, ...extracted };
          const updatedGlobals = await environmentsApi.updateGlobals(mergedGlobals);
          setGlobalVars(updatedGlobals.variables);
        }
      }
    } catch (err: unknown) {
      setResponse(null);
      setAssertionResults([]);
      setExtractionResults([]);
      setErrorMsg(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSending(false);
    }
  };

  const handleCopyResponse = async () => {
    if (!response) return;
    const textToCopy =
      prettyResponse && parsedResponseBody.isJson
        ? parsedResponseBody.formatted
        : response.body;
    await navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const activeParamsCount = params.filter((p) => p.enabled && p.key.trim()).length;
  const activeHeadersCount = headers.filter((h) => h.enabled && h.key.trim()).length;
  const responseHeadersEntries = response ? Object.entries(response.headers) : [];

  return (
    <div className="flex flex-col h-full bg-[#0d0d0d] text-neutral-100">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 py-3 border-b border-neutral-800 bg-[#111111]">
        <div className="flex items-center gap-2.5 min-w-0">
          <MethodBadge method={method} size="sm" />
          <h1 className="text-sm font-medium text-neutral-200 truncate">
            {requestName}
          </h1>
          {savedRequestId && (
            <span className="text-[11px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700">
              Saved
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border border-neutral-800 bg-[#161616] px-2 py-1">
            <Layers size={13} className={activeEnv ? 'text-emerald-400 shrink-0' : 'text-neutral-500 shrink-0'} />
            <select
              value={activeEnv ? String(activeEnv.id) : ''}
              onChange={(e) => handleEnvironmentChange(e.target.value)}
              disabled={switchingEnv}
              aria-label="Active Environment"
              className="bg-transparent text-xs text-neutral-200 outline-none cursor-pointer pr-1 disabled:opacity-50"
            >
              <option value="" className="bg-[#141414] text-neutral-400">
                No Environment
              </option>
              {environments.map((env) => (
                <option key={env.id} value={env.id} className="bg-[#141414] text-neutral-100">
                  {env.name}
                </option>
              ))}
            </select>
            <Link
              to="/environments"
              className="text-[11px] text-neutral-500 hover:text-neutral-200 border-l border-neutral-800 pl-2 transition-colors"
              title="Manage Environments"
            >
              Edit
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setCurlModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-emerald-400
                       hover:text-emerald-300 hover:bg-neutral-800 border border-neutral-800 transition-colors cursor-pointer"
            title={t.importCurlTitle}
          >
            <Terminal size={13} />
            <span className="hidden sm:inline">{t.importCurl}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs text-neutral-400
                       hover:text-neutral-100 hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Clear workspace for a new request"
          >
            <Plus size={13} />
            New
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex flex-col gap-4 p-4 md:p-6 overflow-y-auto">
        {/* Request URL Bar */}
        <div className="flex flex-col sm:flex-row gap-2 relative z-30">
          <div className="flex flex-1 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-[#141414] focus-within:border-neutral-400 dark:focus-within:border-neutral-600 transition-colors">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as HttpMethod)}
              className={`bg-neutral-50 dark:bg-[#181818] border-r border-neutral-200 dark:border-neutral-800 rounded-l-lg px-3 py-2.5 text-xs font-mono font-bold
                          outline-none cursor-pointer ${METHOD_TEXT_COLOR[method]}`}
            >
              {HTTP_METHODS.map((m) => (
                <option key={m} value={m} className="bg-white dark:bg-[#141414] text-neutral-800 dark:text-neutral-100">
                  {m}
                </option>
              ))}
            </select>

            <VariableAutocompleteInput
              value={url}
              onChange={handleUrlChange}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSend();
              }}
              placeholder="https://api.example.com/v1/resource or {{baseUrl}}/users"
              className="w-full bg-transparent px-3.5 py-2.5 text-sm font-mono
                         placeholder-neutral-400 dark:placeholder-neutral-600 outline-none"
              suggestions={variableSuggestions}
            />
          </div>

          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSend}
              disabled={sending}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg
                         bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 disabled:opacity-60
                         text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {sending ? 'Sending...' : 'Send'}
            </button>

            <button
              type="button"
              onClick={() => setSnippetModalOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg
                         border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-[#141414] hover:bg-neutral-100 dark:hover:bg-neutral-800
                         text-neutral-800 dark:text-neutral-200 text-sm font-medium transition-colors cursor-pointer"
              title={t.codeSnippetTitle}
            >
              <Code2 size={15} className="text-blue-500 dark:text-blue-400" />
              <span className="hidden sm:inline">{t.generateCode}</span>
            </button>

            <button
              type="button"
              onClick={() => setSaveModalOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg
                         border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-[#141414] hover:bg-neutral-100 dark:hover:bg-neutral-800
                         text-neutral-800 dark:text-neutral-200 text-sm font-medium transition-colors cursor-pointer"
              title="Save request to collection"
            >
              <Save size={15} />
              <span className="hidden sm:inline">{t.save}</span>
            </button>
          </div>
        </div>

        {/* {{VAR}} Resolved URL Preview */}
        {urlSubstitution && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800/80 bg-neutral-100 dark:bg-[#121212] text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-neutral-500 dark:text-neutral-400 shrink-0">Resolved:</span>
              <span className="font-mono text-neutral-800 dark:text-neutral-300 truncate">{urlSubstitution.resolved}</span>
            </div>
            {urlSubstitution.missing.length > 0 && (
              <span className="text-amber-600 dark:text-amber-400 font-mono text-[11px] shrink-0">
                Undefined: {urlSubstitution.missing.map((k) => `{{${k}}}`).join(', ')}
              </span>
            )}
          </div>
        )}

        {/* Request Config Panel */}
        <section className="rounded-xl border border-neutral-800 bg-[#121212] overflow-hidden">
          {/* Tabs Header */}
          <div className="flex items-center justify-between border-b border-neutral-800 px-3 bg-[#151515]">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'params', label: t.paramsTab, count: activeParamsCount },
                  { id: 'auth', label: t.authTab, dot: auth.type !== 'none' },
                  { id: 'headers', label: t.headersTab, count: activeHeadersCount },
                  { id: 'body', label: t.bodyTab, dot: bodyMode !== 'none' && body.trim().length > 0 },
                  {
                    id: 'tests',
                    label: t.testsTab,
                    count:
                      assertions.filter((a) => a.enabled).length +
                      extractors.filter((e) => e.enabled).length,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer
                    ${
                      activeTab === tab.id
                        ? 'border-blue-500 text-neutral-100'
                        : 'border-transparent text-neutral-500 hover:text-neutral-300'
                    }`}
                >
                  <span>{tab.label}</span>
                  {'count' in tab && tab.count > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-neutral-800 text-neutral-300">
                      {tab.count}
                    </span>
                  )}
                  {'dot' in tab && tab.dot && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  )}
                </button>
              ))}
            </div>

            {activeTab === 'auth' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-neutral-400 flex items-center gap-1.5 mr-2">
                    <KeyRound size={13} className="text-amber-400" />
                    {t.authTypeLabel}:
                  </span>
                  {(
                    [
                      { id: 'none', label: t.authNone },
                      { id: 'bearer', label: t.authBearer },
                      { id: 'basic', label: t.authBasic },
                      { id: 'apikey', label: t.authApiKey },
                    ] as Array<{ id: AuthType; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAuth((prev) => ({ ...prev, type: opt.id }))}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer
                        ${
                          auth.type === opt.id
                            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                            : 'bg-neutral-900 text-neutral-400 border border-neutral-800 hover:text-neutral-200'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {auth.type === 'none' && (
                  <p className="text-xs text-neutral-500">{t.authNoneNotice}</p>
                )}

                {auth.type === 'bearer' && (
                  <div className="flex flex-col gap-1.5 max-w-xl">
                    <label className="text-xs font-medium text-neutral-300">Token</label>
                    <VariableAutocompleteInput
                      value={auth.bearerToken}
                      onChange={(val) => setAuth((prev) => ({ ...prev, bearerToken: val }))}
                      placeholder={t.authTokenPlaceholder}
                      className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                      suggestions={variableSuggestions}
                    />
                  </div>
                )}

                {auth.type === 'basic' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authUsername}</label>
                      <input
                        type="text"
                        value={auth.basicUsername}
                        onChange={(e) => setAuth((prev) => ({ ...prev, basicUsername: e.target.value }))}
                        placeholder="username"
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authPassword}</label>
                      <input
                        type="password"
                        value={auth.basicPassword}
                        onChange={(e) => setAuth((prev) => ({ ...prev, basicPassword: e.target.value }))}
                        placeholder="••••••••"
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>
                )}

                {auth.type === 'apikey' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authKeyName}</label>
                      <input
                        type="text"
                        value={auth.apiKeyName}
                        onChange={(e) => setAuth((prev) => ({ ...prev, apiKeyName: e.target.value }))}
                        placeholder="X-API-Key"
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authKeyValue}</label>
                      <VariableAutocompleteInput
                        value={auth.apiKeyValue}
                        onChange={(val) => setAuth((prev) => ({ ...prev, apiKeyValue: val }))}
                        placeholder="your-api-key or {{apiKey}}"
                        className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                        suggestions={variableSuggestions}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authAddTo}</label>
                      <select
                        value={auth.apiKeyIn}
                        onChange={(e) =>
                          setAuth((prev) => ({ ...prev, apiKeyIn: e.target.value as 'header' | 'query' }))
                        }
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs text-neutral-100 focus:border-blue-500 outline-none cursor-pointer"
                      >
                        <option value="header">{t.authHeaderOption}</option>
                        <option value="query">{t.authQueryOption}</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'headers' && (
              <button
                type="button"
                onClick={handleAddJsonHeader}
                className="text-[11px] text-neutral-400 hover:text-neutral-100 px-2 py-1 rounded
                           hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                + JSON Content-Type
              </button>
            )}
          </div>

          {/* Tab Content */}
          <div className="p-4">
            {activeTab === 'params' && (
              <div className="flex flex-col gap-2">
                <p className="text-[11px] text-neutral-500">
                  Query parameters sync automatically with the URL above.
                </p>
                <KeyValueEditor
                  items={params}
                  onChange={handleParamsChange}
                  keyPlaceholder="Param"
                  valuePlaceholder="Value"
                />
              </div>
            )}

            {activeTab === 'auth' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-neutral-400 flex items-center gap-1.5 mr-2">
                    <KeyRound size={13} className="text-amber-400" />
                    {t.authTypeLabel}:
                  </span>
                  {(
                    [
                      { id: 'none', label: t.authNone },
                      { id: 'bearer', label: t.authBearer },
                      { id: 'basic', label: t.authBasic },
                      { id: 'apikey', label: t.authApiKey },
                    ] as Array<{ id: AuthType; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAuth((prev) => ({ ...prev, type: opt.id }))}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer
                        ${
                          auth.type === opt.id
                            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                            : 'bg-neutral-900 text-neutral-400 border border-neutral-800 hover:text-neutral-200'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {auth.type === 'none' && (
                  <p className="text-xs text-neutral-500">{t.authNoneNotice}</p>
                )}

                {auth.type === 'bearer' && (
                  <div className="flex flex-col gap-1.5 max-w-xl">
                    <label className="text-xs font-medium text-neutral-300">Token</label>
                    <VariableAutocompleteInput
                      value={auth.bearerToken}
                      onChange={(val) => setAuth((prev) => ({ ...prev, bearerToken: val }))}
                      placeholder={t.authTokenPlaceholder}
                      className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                      suggestions={variableSuggestions}
                    />
                  </div>
                )}

                {auth.type === 'basic' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authUsername}</label>
                      <input
                        type="text"
                        value={auth.basicUsername}
                        onChange={(e) => setAuth((prev) => ({ ...prev, basicUsername: e.target.value }))}
                        placeholder="username"
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authPassword}</label>
                      <input
                        type="password"
                        value={auth.basicPassword}
                        onChange={(e) => setAuth((prev) => ({ ...prev, basicPassword: e.target.value }))}
                        placeholder="••••••••"
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>
                )}

                {auth.type === 'apikey' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authKeyName}</label>
                      <input
                        type="text"
                        value={auth.apiKeyName}
                        onChange={(e) => setAuth((prev) => ({ ...prev, apiKeyName: e.target.value }))}
                        placeholder="X-API-Key"
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authKeyValue}</label>
                      <VariableAutocompleteInput
                        value={auth.apiKeyValue}
                        onChange={(val) => setAuth((prev) => ({ ...prev, apiKeyValue: val }))}
                        placeholder="your-api-key or {{apiKey}}"
                        className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs font-mono text-neutral-100 placeholder-neutral-600 focus:border-blue-500 outline-none"
                        suggestions={variableSuggestions}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-neutral-300">{t.authAddTo}</label>
                      <select
                        value={auth.apiKeyIn}
                        onChange={(e) =>
                          setAuth((prev) => ({ ...prev, apiKeyIn: e.target.value as 'header' | 'query' }))
                        }
                        className="rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-xs text-neutral-100 focus:border-blue-500 outline-none cursor-pointer"
                      >
                        <option value="header">{t.authHeaderOption}</option>
                        <option value="query">{t.authQueryOption}</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'headers' && (
              <KeyValueEditor
                items={headers}
                onChange={setHeaders}
                keyPlaceholder="Header"
                valuePlaceholder="Value"
              />
            )}

            {activeTab === 'body' && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(['none', 'json', 'text'] as BodyMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setBodyMode(mode)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer
                          ${
                            bodyMode === mode
                              ? 'bg-neutral-800 text-neutral-100 border border-neutral-700'
                              : 'text-neutral-500 hover:text-neutral-300'
                          }`}
                      >
                        {mode === 'json' ? 'JSON' : mode}
                      </button>
                    ))}
                  </div>

                  {bodyMode === 'json' && (
                    <div className="flex items-center gap-3">
                      {body.trim() && (
                        <span
                          className={`flex items-center gap-1 text-xs ${
                            jsonValidation.valid ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {jsonValidation.valid ? (
                            <>
                              <CheckCircle2 size={13} />
                              Valid JSON
                            </>
                          ) : (
                            <>
                              <AlertCircle size={13} />
                              Invalid JSON
                            </>
                          )}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleFormatBody}
                        disabled={!jsonValidation.valid || !body.trim()}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-neutral-800
                                   text-neutral-300 hover:bg-neutral-800 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <Wand2 size={12} />
                        Format JSON
                      </button>
                    </div>
                  )}
                </div>

                {['GET', 'HEAD', 'OPTIONS'].includes(method) && bodyMode !== 'none' && (
                  <p className="text-xs text-amber-400/90 bg-amber-950/30 border border-amber-900/40 rounded-lg px-3 py-2">
                    Note: {method} requests typically do not send a request body and it will be omitted.
                  </p>
                )}

                {bodyMode === 'none' ? (
                  <p className="text-xs text-neutral-500 py-4 text-center">
                    This request does not have a body. Select JSON or Text above to add one.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <textarea
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      rows={7}
                      spellCheck={false}
                      placeholder={
                        bodyMode === 'json'
                          ? '{\n  "title": "Hello",\n  "userId": 1\n}'
                          : 'Enter raw request body...'
                      }
                      className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] p-3 text-xs font-mono
                                 text-neutral-100 placeholder-neutral-600 outline-none focus:border-neutral-600 resize-y"
                    />
                    {bodyMode === 'json' && !jsonValidation.valid && jsonValidation.error && (
                      <p className="text-[11px] text-red-400 font-mono">{jsonValidation.error}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'tests' && (
              <div className="flex flex-col gap-6">
                {/* Assertions Builder */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                      <FlaskConical size={13} className="text-emerald-400" />
                      {t.assertionsTitle}
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setAssertions((prev) => [
                          ...prev,
                          {
                            id: crypto.randomUUID(),
                            enabled: true,
                            type: 'status_eq',
                            target: '',
                            expected: '200',
                          },
                        ])
                      }
                      className="text-xs text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
                    >
                      {t.addAssertion}
                    </button>
                  </div>

                  {assertions.length === 0 ? (
                    <p className="text-xs text-neutral-500">{t.noAssertions}</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {assertions.map((rule) => (
                        <div key={rule.id} className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(e) =>
                              setAssertions((prev) =>
                                prev.map((r) => (r.id === rule.id ? { ...r, enabled: e.target.checked } : r)),
                              )
                            }
                            className="accent-blue-500 cursor-pointer"
                          />
                          <select
                            value={rule.type}
                            onChange={(e) =>
                              setAssertions((prev) =>
                                prev.map((r) =>
                                  r.id === rule.id ? { ...r, type: e.target.value as AssertionType } : r,
                                ),
                              )
                            }
                            className="rounded-md border border-neutral-800 bg-[#0d0d0d] px-2.5 py-1.5 text-xs text-neutral-200 outline-none cursor-pointer"
                          >
                            <option value="status_eq">Status Code ==</option>
                            <option value="duration_lt">Response Time &lt; (ms)</option>
                            <option value="body_contains">Body Contains</option>
                            <option value="json_exists">JSON Path Exists</option>
                            <option value="json_eq">JSON Path ==</option>
                          </select>

                          {(rule.type === 'json_exists' || rule.type === 'json_eq') && (
                            <input
                              type="text"
                              value={rule.target}
                              onChange={(e) =>
                                setAssertions((prev) =>
                                  prev.map((r) => (r.id === rule.id ? { ...r, target: e.target.value } : r)),
                                )
                              }
                              placeholder="data.items[0].id"
                              className="flex-1 min-w-[140px] rounded-md border border-neutral-800 bg-[#0d0d0d] px-2.5 py-1.5 text-xs font-mono text-neutral-200 placeholder-neutral-600 outline-none focus:border-blue-500"
                            />
                          )}

                          {rule.type !== 'json_exists' && (
                            <input
                              type="text"
                              value={rule.expected}
                              onChange={(e) =>
                                setAssertions((prev) =>
                                  prev.map((r) => (r.id === rule.id ? { ...r, expected: e.target.value } : r)),
                                )
                              }
                              placeholder={rule.type === 'status_eq' ? '200' : rule.type === 'duration_lt' ? '500' : 'Expected value'}
                              className="flex-1 min-w-[140px] rounded-md border border-neutral-800 bg-[#0d0d0d] px-2.5 py-1.5 text-xs font-mono text-neutral-200 placeholder-neutral-600 outline-none focus:border-blue-500"
                            />
                          )}

                          <button
                            type="button"
                            onClick={() => setAssertions((prev) => prev.filter((r) => r.id !== rule.id))}
                            className="p-1.5 rounded-md text-neutral-500 hover:text-red-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Variable Extractors (Request Chaining) */}
                <div className="flex flex-col gap-2.5 border-t border-neutral-800 pt-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                      <Link2 size={13} className="text-blue-400" />
                      {t.extractorsTitle}
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setExtractors((prev) => [
                          ...prev,
                          {
                            id: crypto.randomUUID(),
                            enabled: true,
                            variableName: '',
                            source: 'json',
                            path: '',
                          },
                        ])
                      }
                      className="text-xs text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
                    >
                      {t.addExtractor}
                    </button>
                  </div>

                  {extractors.length === 0 ? (
                    <p className="text-xs text-neutral-500">{t.noExtractors}</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {extractors.map((ext) => (
                        <div key={ext.id} className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            checked={ext.enabled}
                            onChange={(e) =>
                              setExtractors((prev) =>
                                prev.map((x) => (x.id === ext.id ? { ...x, enabled: e.target.checked } : x)),
                              )
                            }
                            className="accent-blue-500 cursor-pointer"
                          />
                          <input
                            type="text"
                            value={ext.variableName}
                            onChange={(e) =>
                              setExtractors((prev) =>
                                prev.map((x) => (x.id === ext.id ? { ...x, variableName: e.target.value } : x)),
                              )
                            }
                            placeholder={t.extractorVarPlaceholder}
                            className="w-44 rounded-md border border-neutral-800 bg-[#0d0d0d] px-2.5 py-1.5 text-xs font-mono text-amber-300 placeholder-neutral-600 outline-none focus:border-blue-500"
                          />
                          <span className="text-xs text-neutral-500">←</span>
                          <select
                            value={ext.source}
                            onChange={(e) =>
                              setExtractors((prev) =>
                                prev.map((x) =>
                                  x.id === ext.id ? { ...x, source: e.target.value as 'json' | 'header' } : x,
                                ),
                              )
                            }
                            className="rounded-md border border-neutral-800 bg-[#0d0d0d] px-2.5 py-1.5 text-xs text-neutral-200 outline-none cursor-pointer"
                          >
                            <option value="json">JSON Body</option>
                            <option value="header">Header</option>
                          </select>
                          <input
                            type="text"
                            value={ext.path}
                            onChange={(e) =>
                              setExtractors((prev) =>
                                prev.map((x) => (x.id === ext.id ? { ...x, path: e.target.value } : x)),
                              )
                            }
                            placeholder={t.extractorPathPlaceholder}
                            className="flex-1 min-w-[160px] rounded-md border border-neutral-800 bg-[#0d0d0d] px-2.5 py-1.5 text-xs font-mono text-neutral-200 placeholder-neutral-600 outline-none focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => setExtractors((prev) => prev.filter((x) => x.id !== ext.id))}
                            className="p-1.5 rounded-md text-neutral-500 hover:text-red-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Response Viewer */}
        <section className="flex-1 min-h-[280px] flex flex-col rounded-xl border border-neutral-800 bg-[#121212] overflow-hidden">
          {/* Response Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-neutral-800 bg-[#151515]">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Response
              </span>

              {response && (
                <>
                  {lastExecutedMethod && <MethodBadge method={lastExecutedMethod} size="sm" />}
                  <span
                    className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${getStatusBadgeStyle(
                      response.status,
                    )}`}
                  >
                    {response.status} {response.statusText}
                  </span>
                  <span className="flex items-center gap-1 text-xs font-mono text-neutral-400">
                    <Clock size={12} className="text-neutral-500" />
                    {formatDuration(response.durationMs)}
                  </span>
                  <span className="flex items-center gap-1 text-xs font-mono text-neutral-400">
                    <HardDrive size={12} className="text-neutral-500" />
                    {formatBytes(response.sizeBytes)}
                  </span>
                </>
              )}
            </div>

            {response && (
              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-md border border-neutral-800 bg-[#0d0d0d] p-0.5">
                  <button
                    type="button"
                    onClick={() => setResponseTab('body')}
                    className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                      responseTab === 'body'
                        ? 'bg-neutral-800 text-neutral-100 font-medium'
                        : 'text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    {t.responseBody}
                  </button>
                  <button
                    type="button"
                    onClick={() => setResponseTab('headers')}
                    className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                      responseTab === 'headers'
                        ? 'bg-neutral-800 text-neutral-100 font-medium'
                        : 'text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    {t.responseHeaders} ({responseHeadersEntries.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setResponseTab('types')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                      responseTab === 'types'
                        ? 'bg-neutral-800 text-neutral-100 font-medium'
                        : 'text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    <FileCode2 size={13} className="text-blue-400" />
                    <span>{t.tsTypes}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setResponseTab('diff')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                      responseTab === 'diff'
                        ? 'bg-neutral-800 text-neutral-100 font-medium'
                        : 'text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    <GitCompare size={13} className="text-amber-400" />
                    <span>{t.diffTab}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setResponseTab('tests')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                      responseTab === 'tests'
                        ? 'bg-neutral-800 text-neutral-100 font-medium'
                        : 'text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    <FlaskConical size={13} className="text-emerald-400" />
                    <span>{t.testResultsTab}</span>
                    {assertionResults.length > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                          assertionResults.every((r) => r.passed)
                            ? 'bg-emerald-950 text-emerald-400'
                            : 'bg-red-950 text-red-400'
                        }`}
                      >
                        {assertionResults.filter((r) => r.passed).length}/{assertionResults.length}
                      </span>
                    )}
                  </button>
                </div>

                {responseTab === 'body' && parsedResponseBody.isJson && (
                  <button
                    type="button"
                    onClick={() => setPrettyResponse((v) => !v)}
                    className={`px-2.5 py-1 rounded text-xs border transition-colors cursor-pointer ${
                      prettyResponse
                        ? 'border-neutral-700 bg-neutral-800 text-neutral-100'
                        : 'border-neutral-800 text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    {prettyResponse ? t.pretty : t.raw}
                  </button>
                )}

                {responseTab === 'types' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!generatedTypes) return;
                      await navigator.clipboard.writeText(generatedTypes);
                      setCopiedTypes(true);
                      setTimeout(() => setCopiedTypes(false), 1500);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-neutral-800
                               text-neutral-300 hover:bg-neutral-800 transition-colors cursor-pointer"
                  >
                    {copiedTypes ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    {copiedTypes ? t.copied : t.copyTypes}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCopyResponse}
                    className="flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-neutral-800
                               text-neutral-300 hover:bg-neutral-800 transition-colors cursor-pointer"
                  >
                    {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    {copied ? t.copied : t.copy}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Response Body / States */}
          <div className="flex-1 p-4 overflow-auto">
            {sending && (
              <div className="flex flex-col items-center justify-center h-48 gap-2 text-neutral-500">
                <Loader2 size={24} className="animate-spin text-blue-500" />
                <p className="text-xs">Executing HTTP request via backend proxy...</p>
              </div>
            )}

            {!sending && errorMsg && (
              <div className="flex items-start gap-2.5 p-4 rounded-lg border border-red-900/50 bg-red-950/20 text-red-400">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <div className="text-xs flex flex-col gap-1">
                  <span className="font-semibold">Request Error</span>
                  <span className="font-mono text-red-300">{errorMsg}</span>
                </div>
              </div>
            )}

            {!sending && !errorMsg && !response && (
              <div className="flex flex-col items-center justify-center h-48 gap-3 text-neutral-500">
                <Send size={28} className="opacity-25" />
                <p className="text-xs">Enter a URL and click Send to inspect the response</p>
                <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                  {QUICK_EXAMPLES.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      onClick={() => {
                        setMethod(ex.method);
                        handleUrlChange(ex.url);
                        if (ex.method === 'POST') {
                          setBodyMode('json');
                          setBody('{\n  "title": "Coursework Test",\n  "body": "Hello API",\n  "userId": 1\n}');
                        }
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-md border border-neutral-800 bg-[#161616]
                                 text-neutral-400 hover:text-neutral-100 hover:border-neutral-700 transition-colors cursor-pointer"
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!sending && !errorMsg && response && responseTab === 'body' && (
              <pre className="text-xs font-mono text-neutral-200 whitespace-pre-wrap break-words leading-relaxed">
                {prettyResponse && parsedResponseBody.isJson
                  ? parsedResponseBody.formatted
                  : response.body || '(Empty response body)'}
              </pre>
            )}

            {!sending && !errorMsg && response && responseTab === 'headers' && (
              <div className="border border-neutral-800 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-[#161616] text-neutral-400 border-b border-neutral-800">
                    <tr>
                      <th className="px-3 py-2 font-medium w-1/3">Header</th>
                      <th className="px-3 py-2 font-medium">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/70">
                    {responseHeadersEntries.map(([key, val]) => (
                      <tr key={key} className="hover:bg-neutral-900/50">
                        <td className="px-3 py-2 text-neutral-300 font-medium break-all">{key}</td>
                        <td className="px-3 py-2 text-neutral-400 break-all">{val}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {!sending && !errorMsg && response && responseTab === 'types' && (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-neutral-400">
                  {parsedResponseBody.isJson ? t.typesGeneratedNotice : t.noValidJson}
                </p>
                <pre className="p-3.5 rounded-lg border border-neutral-800 bg-[#0d0d0d] text-xs font-mono text-blue-300 leading-relaxed overflow-x-auto whitespace-pre">
                  {generatedTypes}
                </pre>
              </div>
            )}

            {!sending && !errorMsg && response && responseTab === 'diff' && (
              <div className="flex flex-col gap-3">
                {/* Scope selector: Same URL vs All History */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-lg border border-neutral-800 bg-[#161616]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center rounded-md border border-neutral-800 bg-[#0d0d0d] p-0.5">
                      <button
                        type="button"
                        onClick={() => setDiffScope('same-url')}
                        className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                          diffScope === 'same-url'
                            ? 'bg-neutral-800 text-neutral-100 font-medium'
                            : 'text-neutral-500 hover:text-neutral-300'
                        }`}
                      >
                        {t.diffScopeSameUrl}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiffScope('all')}
                        className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                          diffScope === 'all'
                            ? 'bg-neutral-800 text-neutral-100 font-medium'
                            : 'text-neutral-500 hover:text-neutral-300'
                        }`}
                      >
                        {t.diffScopeAllHistory}
                      </button>
                    </div>

                    {diffHistoryCandidates.length > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-neutral-400 font-medium">{t.diffSelectTarget}</span>
                        <select
                          value={effectiveDiffId ?? ''}
                          onChange={(e) => setSelectedDiffId(Number(e.target.value))}
                          className="bg-[#0d0d0d] border border-neutral-700 rounded px-2.5 py-1 text-xs text-neutral-200 outline-none cursor-pointer max-w-xs md:max-w-md truncate"
                        >
                          {diffHistoryCandidates.map((entry, idx) => (
                            <option key={entry.id} value={entry.id}>
                              #{entry.id} — [{entry.method}] {entry.url} ({entry.status_code ?? 'Err'})
                              {idx === 0 ? ' [Latest]' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <span className="flex items-center gap-1.5 text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>+ {t.diffCurrentRun}</span>
                    </span>
                    <span className="flex items-center gap-1.5 text-red-400">
                      <span className="w-2 h-2 rounded-full bg-red-500" />
                      <span>- Selected</span>
                    </span>
                  </div>
                </div>

                {diffHistoryCandidates.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-6 text-center">
                    {t.diffNoPrevious}
                  </p>
                ) : diffLines.every((l) => l.type === 'unchanged') ? (
                  <p className="text-xs text-emerald-400 py-6 text-center bg-emerald-950/20 border border-emerald-900/40 rounded-lg">
                    {t.diffIdentical}
                  </p>
                ) : (
                  <div className="rounded-lg border border-neutral-800 bg-[#0d0d0d] font-mono text-xs overflow-x-auto p-2.5 leading-relaxed">
                    {diffLines.map((line, i) => {
                      let bg = 'text-neutral-300';
                      let prefix = '  ';
                      if (line.type === 'added') {
                        bg = 'bg-emerald-950/40 text-emerald-300 border-l-2 border-emerald-500 pl-1.5';
                        prefix = '+ ';
                      } else if (line.type === 'removed') {
                        bg = 'bg-red-950/40 text-red-300 border-l-2 border-red-500 pl-1.5';
                        prefix = '- ';
                      }
                      return (
                        <div key={i} className={`py-0.5 whitespace-pre ${bg}`}>
                          {prefix}{line.text}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {!sending && !errorMsg && response && responseTab === 'tests' && (
              <div className="flex flex-col gap-4">
                {assertionResults.length === 0 && extractionResults.length === 0 ? (
                  <p className="text-xs text-neutral-500">{t.noAssertions}</p>
                ) : (
                  <>
                    {assertionResults.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <h4 className="text-xs font-semibold text-neutral-300">{t.assertionsTitle}</h4>
                        {assertionResults.map((res) => (
                          <div
                            key={res.ruleId}
                            className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs ${
                              res.passed
                                ? 'border-emerald-800/50 bg-emerald-950/20 text-emerald-300'
                                : 'border-red-800/50 bg-red-950/20 text-red-300'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              {res.passed ? (
                                <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                              ) : (
                                <AlertCircle size={14} className="text-red-400 shrink-0" />
                              )}
                              <span className="font-medium">{res.label}</span>
                            </div>
                            <span className="font-mono text-[11px] opacity-80">
                              actual: {res.actual}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {extractionResults.length > 0 && (
                      <div className="flex flex-col gap-2 border-t border-neutral-800 pt-3">
                        <h4 className="text-xs font-semibold text-neutral-300">{t.extractedNotice}</h4>
                        {extractionResults.map((ext) => (
                          <div
                            key={ext.extractorId}
                            className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-mono ${
                              ext.success
                                ? 'border-blue-800/50 bg-blue-950/20 text-blue-300'
                                : 'border-amber-800/50 bg-amber-950/20 text-amber-300'
                            }`}
                          >
                            <span>{`{{${ext.variableName}}}`}</span>
                            <span className="truncate max-w-md">
                              {ext.success ? ext.value : 'Not found'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Import cURL Modal */}
      <ImportCurlModal
        isOpen={curlModalOpen}
        onClose={() => setCurlModalOpen(false)}
        onImport={handleImportCurl}
        lang={lang}
      />

      {/* Code Snippet Modal */}
      <CodeSnippetModal
        isOpen={snippetModalOpen}
        onClose={() => setSnippetModalOpen(false)}
        method={method}
        url={url}
        headers={[
          ...Object.entries(buildAuthInjection().authHeaders).map(([key, value]) => ({
            key,
            value,
            enabled: true,
          })),
          ...headers,
        ]}
        body={bodyMode === 'none' ? '' : body}
      />

      {/* Save Request Modal */}
      {saveModalOpen && (
        <SaveRequestModal
          onClose={() => setSaveModalOpen(false)}
          initialName={requestName === 'Untitled Request' ? '' : requestName}
          method={method}
          url={url}
          headers={headers}
          params={params}
          body={bodyMode === 'none' ? '' : body}
          assertions={assertions}
          extractors={extractors}
          existingRequestId={savedRequestId}
          existingCollectionId={savedCollectionId}
          onSaved={(saved) => {
            setSavedRequestId(saved.id);
            setSavedCollectionId(saved.collection_id);
            setRequestName(saved.name);
          }}
        />
      )}
    </div>
  );
}
