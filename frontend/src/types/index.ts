// ── HTTP ──────────────────────────────────────────────────────────────────────
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface KeyValue {
  key: string;
  value: string;
  enabled: boolean;
}

// ── API entities (mirror backend types) ───────────────────────────────────────
export interface Collection {
  id: number;
  name: string;
  description: string;
  created_at: number;
}

export interface ApiRequest {
  id: number;
  collection_id: number | null;
  name: string;
  method: string;
  url: string;
  headers: string;  // JSON: KeyValue[]
  params: string;   // JSON: KeyValue[]
  body: string;
  assertions?: string; // JSON: AssertionRule[]
  extractors?: string; // JSON: VariableExtractor[]
  created_at: number;
}

export interface HistoryEntry {
  id: number;
  request_id: number | null;
  method: string;
  url: string;
  request_headers: string;
  request_body: string;
  status_code: number | null;
  status_text: string | null;
  response_headers: string;
  response_body: string;
  duration_ms: number | null;
  size_bytes: number | null;
  executed_at: number;
}

export interface Environment {
  id: number;
  name: string;
  variables: string; // JSON: Record<string, string>
  is_active: number; // 0 | 1
  created_at: number;
}

// ── Proxy response ─────────────────────────────────────────────────────────────
export interface ProxyResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  durationMs: number;
  sizeBytes: number;
}

export interface ProxyError {
  error: string;
  durationMs: number;
}

// ── Paginated history ──────────────────────────────────────────────────────────
export interface HistoryPage {
  items: HistoryEntry[];
  total: number;
  limit: number;
  offset: number;
}

// ── Auth Config ────────────────────────────────────────────────────────────────
export type AuthType = 'none' | 'bearer' | 'basic' | 'apikey';

export interface AuthConfig {
  type: AuthType;
  bearerToken: string;
  basicUsername: string;
  basicPassword: string;
  apiKeyName: string;
  apiKeyValue: string;
  apiKeyIn: 'header' | 'query';
}

// ── History Analytics ──────────────────────────────────────────────────────────
export interface HistoryAnalytics {
  summary: {
    totalRequests: number;
    successCount: number;
    redirectCount: number;
    clientErrorCount: number;
    serverErrorCount: number;
    failedCount: number;
    successRate: number;
    avgDurationMs: number;
    minDurationMs: number;
    maxDurationMs: number;
    p95DurationMs: number;
    stdDevDurationMs: number;
    avgSizeBytes: number;
    totalBytes: number;
  };
  methodCounts: Record<string, number>;
  statusGroups: Record<string, number>;
  topEndpoints: Array<{
    method: string;
    url: string;
    count: number;
    avgDurationMs: number;
    errorRate: number;
  }>;
  recentTimeline: Array<{
    id: number;
    method: string;
    url: string;
    statusCode: number | null;
    durationMs: number;
    executedAt: number;
  }>;
}

// ── Assertions & Variable Chaining ─────────────────────────────────────────────
export type AssertionType =
  | 'status_eq'
  | 'duration_lt'
  | 'body_contains'
  | 'json_exists'
  | 'json_eq';

export interface AssertionRule {
  id: string;
  enabled: boolean;
  type: AssertionType;
  target: string;   // JSON path for json_exists / json_eq
  expected: string; // expected value, status code, ms, or substring
}

export interface AssertionResult {
  ruleId: string;
  type: AssertionType;
  label: string;
  passed: boolean;
  actual: string;
  expected: string;
}

export interface VariableExtractor {
  id: string;
  enabled: boolean;
  variableName: string;
  source: 'json' | 'header';
  path: string; // e.g. "data.token" or "X-Request-Id"
}

export interface ExtractionResult {
  extractorId: string;
  variableName: string;
  value: string | null;
  success: boolean;
}
