import type {
  Collection,
  ApiRequest,
  AssertionRule,
  VariableExtractor,
  HistoryPage,
  HistoryAnalytics,
  Environment,
  ProxyResponse,
  KeyValue,
} from '../types';

const BASE = import.meta.env.DEV ? 'http://localhost:3001/api' : '/api';

// ── Generic fetch helper ───────────────────────────────────────────────────────
async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json();
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

// ── Collections ────────────────────────────────────────────────────────────────
export const collectionsApi = {
  getAll: () => request<Collection[]>('/collections'),

  create: (name: string, description = '') =>
    request<Collection>('/collections', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    }),

  update: (id: number, data: Partial<Pick<Collection, 'name' | 'description'>>) =>
    request<Collection>(`/collections/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  remove: (id: number) => request<void>(`/collections/${id}`, { method: 'DELETE' }),
};

// ── Requests ───────────────────────────────────────────────────────────────────
export const requestsApi = {
  getByCollection: (collectionId: number) =>
    request<ApiRequest[]>(`/requests?collectionId=${collectionId}`),

  getAll: () => request<ApiRequest[]>('/requests'),

  create: (data: {
    collection_id?: number | null;
    name: string;
    method: string;
    url: string;
    headers: KeyValue[];
    params: KeyValue[];
    body: string;
    assertions?: AssertionRule[];
    extractors?: VariableExtractor[];
  }) =>
    request<ApiRequest>('/requests', {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        headers: JSON.stringify(data.headers),
        params: JSON.stringify(data.params),
        assertions: JSON.stringify(data.assertions ?? []),
        extractors: JSON.stringify(data.extractors ?? []),
      }),
    }),

  update: (id: number, data: Partial<ApiRequest>) =>
    request<ApiRequest>(`/requests/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  remove: (id: number) => request<void>(`/requests/${id}`, { method: 'DELETE' }),
};

// ── Proxy ──────────────────────────────────────────────────────────────────────
export const proxyApi = {
  send: (data: {
    method: string;
    url: string;
    headers: Record<string, string>;
    body?: string;
    requestId?: number;
  }) =>
    request<ProxyResponse>('/proxy', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// ── History ────────────────────────────────────────────────────────────────────
export const historyApi = {
  getPage: (limit = 50, offset = 0) =>
    request<HistoryPage>(`/history?limit=${limit}&offset=${offset}`),

  getAnalytics: () => request<HistoryAnalytics>('/history/analytics'),

  remove: (id: number) => request<void>(`/history/${id}`, { method: 'DELETE' }),

  clearAll: () => request<void>('/history', { method: 'DELETE' }),

  exportUrl: (format: 'json' | 'csv') =>
    `${BASE}/history/export?format=${format}`,
};

// ── Environments ───────────────────────────────────────────────────────────────
export const environmentsApi = {
  getAll: () => request<Environment[]>('/environments'),

  create: (name: string, variables: Record<string, string> = {}) =>
    request<Environment>('/environments', {
      method: 'POST',
      body: JSON.stringify({ name, variables }),
    }),

  update: (id: number, data: { name?: string; variables?: Record<string, string> }) =>
    request<Environment>(`/environments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  remove: (id: number) => request<void>(`/environments/${id}`, { method: 'DELETE' }),

  activate: (id: number) =>
    request<Environment>(`/environments/${id}/activate`, { method: 'POST' }),

  deactivateAll: () =>
    request<{ ok: boolean }>('/environments/deactivate-all', { method: 'POST' }),

  getGlobals: () =>
    request<{ variables: Record<string, string> }>('/environments/globals'),

  updateGlobals: (variables: Record<string, string>) =>
    request<{ variables: Record<string, string> }>('/environments/globals', {
      method: 'PUT',
      body: JSON.stringify({ variables }),
    }),
};
