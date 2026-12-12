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
  headers: string; // JSON string: KeyValue[]
  params: string;  // JSON string: KeyValue[]
  body: string;
  assertions: string; // JSON string: AssertionRule[]
  extractors: string; // JSON string: VariableExtractor[]
  created_at: number;
}

export interface HistoryEntry {
  id: number;
  request_id: number | null;
  method: string;
  url: string;
  request_headers: string;  // JSON string
  request_body: string;
  status_code: number | null;
  status_text: string | null;
  response_headers: string; // JSON string
  response_body: string;
  duration_ms: number | null;
  size_bytes: number | null;
  executed_at: number;
}

export interface Environment {
  id: number;
  name: string;
  variables: string; // JSON string: Record<string, string>
  is_active: number; // 0 | 1 (SQLite boolean)
  created_at: number;
}

export interface ProxyRequestBody {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  requestId?: number;
}
