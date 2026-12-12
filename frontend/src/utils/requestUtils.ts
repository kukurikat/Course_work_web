import type { KeyValue } from '../types';

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

/**
 * Algorithm 2a: Parse query parameters from any URL string (including URLs with {{VAR}} placeholders).
 * Preserves any disabled rows that the user unchecked in the Params editor.
 */
export function urlToParams(url: string, existingParams: KeyValue[] = []): KeyValue[] {
  const qIndex = url.indexOf('?');
  const disabledRows = existingParams.filter((p) => !p.enabled);

  if (qIndex === -1) {
    return disabledRows;
  }

  const afterQuery = url.slice(qIndex + 1);
  const hashIndex = afterQuery.indexOf('#');
  const queryString = hashIndex === -1 ? afterQuery : afterQuery.slice(0, hashIndex);

  if (!queryString) {
    return disabledRows;
  }

  const parsedEnabled: KeyValue[] = queryString
    .split('&')
    .filter((pair) => pair.length > 0)
    .map((pair) => {
      const eqIndex = pair.indexOf('=');
      if (eqIndex === -1) {
        return { key: safeDecode(pair), value: '', enabled: true };
      }
      return {
        key: safeDecode(pair.slice(0, eqIndex)),
        value: safeDecode(pair.slice(eqIndex + 1)),
        enabled: true,
      };
    });

  return [...parsedEnabled, ...disabledRows];
}

/**
 * Algorithm 2b: Rebuild URL string from base URL + enabled KeyValue query params.
 * Keeps {{VAR_NAME}} placeholders readable instead of percent-encoding curly braces.
 */
export function paramsToUrl(currentUrl: string, params: KeyValue[]): string {
  const hashIndex = currentUrl.indexOf('#');
  const hash = hashIndex !== -1 ? currentUrl.slice(hashIndex) : '';
  const withoutHash = hashIndex !== -1 ? currentUrl.slice(0, hashIndex) : currentUrl;

  const qIndex = withoutHash.indexOf('?');
  const baseUrl = qIndex !== -1 ? withoutHash.slice(0, qIndex) : withoutHash;

  const activeParams = params.filter((p) => p.enabled && p.key.trim() !== '');
  if (activeParams.length === 0) {
    return `${baseUrl}${hash}`;
  }

  const encodePreserveVars = (str: string) =>
    encodeURIComponent(str).replace(/%7B%7B(\w+)%7D%7D/gi, '{{$1}}');

  const query = activeParams
    .map((p) => `${encodePreserveVars(p.key)}=${encodePreserveVars(p.value)}`)
    .join('&');

  return `${baseUrl}?${query}${hash}`;
}

/**
 * Algorithm 3a: Validate and pretty-print JSON input.
 */
export function validateAndFormatJson(raw: string): {
  valid: boolean;
  formatted: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, formatted: '' };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return {
      valid: true,
      formatted: JSON.stringify(parsed, null, 2),
    };
  } catch (err: unknown) {
    return {
      valid: false,
      formatted: raw,
      error: err instanceof Error ? err.message : 'Invalid JSON',
    };
  }
}

/**
 * Algorithm 3b: Try to pretty-print an HTTP response body if it is valid JSON.
 */
export function tryPrettyPrintBody(body: string): { isJson: boolean; formatted: string } {
  const trimmed = body.trim();
  if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    return { isJson: false, formatted: body };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return { isJson: true, formatted: JSON.stringify(parsed, null, 2) };
  } catch {
    return { isJson: false, formatted: body };
  }
}

/**
 * Convert enabled KeyValue rows into a plain headers dictionary.
 */
export function keyValuesToRecord(items: KeyValue[]): Record<string, string> {
  const record: Record<string, string> = {};
  for (const item of items) {
    const key = item.key.trim();
    if (item.enabled && key) {
      record[key] = item.value;
    }
  }
  return record;
}

/**
 * Format byte size into human-readable units.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Format duration in milliseconds.
 */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

/**
 * Algorithm 1 (Frontend preview): Substitute {{VAR_NAME}} placeholders using active environment variables.
 */
export function substituteVariables(
  text: string,
  vars: Record<string, string>,
): { resolved: string; missing: string[]; replacedCount: number } {
  const missingSet = new Set<string>();
  let replacedCount = 0;

  const resolved = text.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      replacedCount += 1;
      return vars[key];
    }
    missingSet.add(key);
    return match;
  });

  return {
    resolved,
    missing: Array.from(missingSet),
    replacedCount,
  };
}

/**
 * Format Unix epoch seconds into readable local date/time string.
 */
export function formatTimestamp(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
